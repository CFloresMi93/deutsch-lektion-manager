// Handler of the `collection` job (specs/colecciones-ia.md "Trabajo collection"):
// one AI call, each entry validated alone (no retry), saved without duplicates,
// senses the user already has removed, the first `size` put in a new collection.
// Idempotent: the collection id is stored in the job in the same transaction
// that creates the collection, and a rerun returns it without calling the AI.
import { collectionAiFunction } from "../ai/collection";
import { JobFailedError, type JobContext } from "../ai/jobs/registry";
import { aiJobsStore } from "../ai/jobs/store";
import { COLLECTION_DESCRIPTION_MAX, COLLECTION_TITLE_MAX, type CollectionOutput } from "../ai/schemas/collection";
import { runInTransaction } from "../lib/client";
import { clock } from "../lib/clock";
import { askCollectionAi, runCollectionAiJob, validDrafts } from "./ai-collection-jobs";
import type { CollectionJobPayload, CollectionJobResult } from "./ai-jobs.service";
import { collectionsService } from "./collections.service";
import { lexemesService } from "./lexemes.service";

/** Public job error of specs/api-v2.md `AiJob`. */
const NO_VALID_WORDS = "NO_VALID_WORDS";

const DEFAULT_TITLE = "Colección";

function collectionTexts(output: CollectionOutput, payload: CollectionJobPayload) {
  const title = output.title.trim().slice(0, COLLECTION_TITLE_MAX) || payload.topic?.slice(0, COLLECTION_TITLE_MAX) || DEFAULT_TITLE;
  const description = output.description.trim().slice(0, COLLECTION_DESCRIPTION_MAX) || null;
  return { name: title, description };
}

async function buildCollection(job: JobContext<CollectionJobPayload>, userId: string): Promise<CollectionJobResult> {
  const { payload } = job;
  const output = await askCollectionAi(collectionAiFunction, payload, userId);
  const drafts = validDrafts(output.entries, await lexemesService.validationContext());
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

/** The unit reserved by POST /ai/collections goes back when no collection comes out. */
export const runCollectionJob = (job: JobContext<CollectionJobPayload>) => runCollectionAiJob(job, buildCollection);
