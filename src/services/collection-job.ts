// Handler of the `collection` job (specs/colecciones-ia.md "Trabajo collection"):
// one AI call, each entry validated alone (no retry), saved without duplicates,
// senses the user already has removed, the first `size` put in a new collection.
// Idempotent: the collection id is stored in the job in the same transaction
// that creates the collection, and a rerun returns it without calling the AI.
import { AiUnavailableError } from "../ai/brake";
import { collectionAiFunction } from "../ai/collection";
import { JOB_MAX_ATTEMPTS } from "../ai/config";
import { AiBadResponseError, runAiFunction } from "../ai/functions";
import { JobFailedError, type JobContext } from "../ai/jobs/registry";
import { aiJobsStore } from "../ai/jobs/store";
import { aiQuota } from "../ai/quota";
import { quotaDay } from "../ai/reset-time";
import { COLLECTION_DESCRIPTION_MAX, COLLECTION_TITLE_MAX, type CollectionOutput } from "../ai/schemas/collection";
import { isClosedClassEntry, toLexemeDraft } from "../ai/schemas/enrich";
import { validateLexeme, type LexemeDraft, type ValidationContext } from "../ai/validate/lexeme";
import { runInTransaction } from "../lib/client";
import { clock } from "../lib/clock";
import { logger } from "../lib/logger";
import type { CollectionJobPayload, CollectionJobResult } from "./ai-jobs.service";
import { collectionsService } from "./collections.service";
import { lexemesService } from "./lexemes.service";

/** Public job errors of specs/api-v2.md `AiJob`. */
const NO_VALID_WORDS = "NO_VALID_WORDS";
const AI_FAILED = "AI_FAILED";

const DEFAULT_TITLE = "Colección";

/** The valid open-class entries, each cut to its first sense (the one that fits the topic). */
function validDrafts(output: CollectionOutput, context: ValidationContext): LexemeDraft[] {
  const drafts: LexemeDraft[] = [];
  for (const entry of output.entries) {
    if (isClosedClassEntry(entry)) continue;
    const result = validateLexeme(toLexemeDraft({ ...entry, senses: entry.senses.slice(0, 1) }), context);
    if (result.ok) drafts.push(result.lexeme);
    else logger.warn({ lemma: entry.lemma, pos: entry.pos, errors: result.errors }, "Collection entry discarded");
  }
  return drafts;
}

function collectionTexts(output: CollectionOutput, payload: CollectionJobPayload) {
  const title = output.title.trim().slice(0, COLLECTION_TITLE_MAX) || payload.topic?.slice(0, COLLECTION_TITLE_MAX) || DEFAULT_TITLE;
  const description = output.description.trim().slice(0, COLLECTION_DESCRIPTION_MAX) || null;
  return { name: title, description };
}

async function askAi(payload: CollectionJobPayload, userId: string): Promise<CollectionOutput> {
  try {
    return (await runAiFunction(collectionAiFunction, payload, userId)).value;
  } catch (error) {
    // Two answers that do not fit the schema: more attempts would only spend calls
    if (error instanceof AiBadResponseError) throw new JobFailedError(AI_FAILED);
    throw error;
  }
}

async function buildCollection(job: JobContext<CollectionJobPayload>, userId: string): Promise<CollectionJobResult> {
  const { payload } = job;
  const output = await askAi(payload, userId);
  const drafts = validDrafts(output, await lexemesService.validationContext());
  if (drafts.length === 0) throw new JobFailedError(NO_VALID_WORDS);

  return await runInTransaction(async () => {
    const saved = await lexemesService.saveMany(drafts);
    const candidates = [...new Set(saved.map((lexeme) => lexeme.senseIds[0]!))];
    const owned = await collectionsService.ownedSenseIds(userId, candidates);
    const chosen = candidates.filter((id) => !owned.has(id)).slice(0, payload.size);
    if (chosen.length === 0) throw new JobFailedError(NO_VALID_WORDS);

    const collectionId = await collectionsService.createWithItems(userId, collectionTexts(output, payload), chosen);
    const result: CollectionJobResult = { collectionId, addedCount: chosen.length };
    await aiJobsStore.saveResult(job.id, result, clock.now());
    return result;
  });
}

/** True when the job will not be tried again after `error`. */
const isFinalFailure = (error: unknown, attempt: number) =>
  error instanceof JobFailedError || (!(error instanceof AiUnavailableError) && attempt >= JOB_MAX_ATTEMPTS);

export async function runCollectionJob(job: JobContext<CollectionJobPayload>): Promise<CollectionJobResult> {
  const stored = await aiJobsStore.get(job.id);
  const previous = stored?.result as Partial<CollectionJobResult> | null | undefined;
  if (previous?.collectionId) return previous as CollectionJobResult;
  if (!job.userId || !stored) throw new JobFailedError(AI_FAILED);

  try {
    return await buildCollection(job, job.userId);
  } catch (error) {
    // The unit reserved by POST /ai/collections goes back when no collection comes out
    if (isFinalFailure(error, job.attempt)) {
      await aiQuota.release({ userId: job.userId, fn: "collections", day: quotaDay(stored.createdAt) });
    }
    throw error;
  }
}
