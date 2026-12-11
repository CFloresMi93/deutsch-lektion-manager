// What the AI collection jobs share (`collection`, specs/colecciones-ia.md, and
// `expand`, specs/colecciones-ia-ampliar.md): the AI call, the validation of
// each entry without retry, idempotent reruns and the `collections` unit given
// back when the job fails for good.
import { AiUnavailableError } from "../ai/brake";
import { JOB_MAX_ATTEMPTS } from "../ai/config";
import { AiBadResponseError, runAiFunction, type AiFunctionDefinition } from "../ai/functions";
import { JobFailedError, type JobContext } from "../ai/jobs/registry";
import { aiJobsStore } from "../ai/jobs/store";
import { aiQuota } from "../ai/quota";
import { quotaDay } from "../ai/reset-time";
import type { CollectionEntry } from "../ai/schemas/collection";
import { isClosedClassEntry, toLexemeDraft } from "../ai/schemas/enrich";
import { validateLexeme, type LexemeDraft, type ValidationContext } from "../ai/validate/lexeme";
import { logger } from "../lib/logger";

/** Public job error of specs/api-v2.md `AiJob` when the AI fails for good. */
export const AI_FAILED = "AI_FAILED";

/** The valid open-class entries, each cut to its first sense (the one that fits the topic). */
export function validDrafts(entries: readonly CollectionEntry[], context: ValidationContext): LexemeDraft[] {
  const drafts: LexemeDraft[] = [];
  for (const entry of entries) {
    if (isClosedClassEntry(entry)) continue;
    const result = validateLexeme(toLexemeDraft({ ...entry, senses: entry.senses.slice(0, 1) }), context);
    if (result.ok) drafts.push(result.lexeme);
    else logger.warn({ lemma: entry.lemma, pos: entry.pos, errors: result.errors }, "Collection entry discarded");
  }
  return drafts;
}

/** One AI call; two answers that do not fit the schema fail the job (more attempts would only spend calls). */
export async function askCollectionAi<I, O>(definition: AiFunctionDefinition<I, O>, input: I, userId: string): Promise<O> {
  try {
    return (await runAiFunction(definition, input, userId)).value;
  } catch (error) {
    if (error instanceof AiBadResponseError) throw new JobFailedError(AI_FAILED);
    throw error;
  }
}

/** True when the job will not be tried again after `error`. */
const isFinalFailure = (error: unknown, attempt: number) =>
  error instanceof JobFailedError || (!(error instanceof AiUnavailableError) && attempt >= JOB_MAX_ATTEMPTS);

/**
 * Runs `build` for a job that spent one `collections` unit at the request.
 * A rerun after `build` saved its result (with `aiJobsStore.saveResult`, in
 * the same transaction as its writes) returns that result without calling the
 * AI; the unit goes back when the job fails for good.
 */
export async function runCollectionAiJob<P, R extends { collectionId: string }>(
  job: JobContext<P>,
  build: (job: JobContext<P>, userId: string) => Promise<R>,
): Promise<R> {
  const stored = await aiJobsStore.get(job.id);
  const previous = stored?.result as Partial<R> | null | undefined;
  if (previous?.collectionId) return previous as R;
  if (!job.userId || !stored) throw new JobFailedError(AI_FAILED);

  try {
    return await build(job, job.userId);
  } catch (error) {
    if (isFinalFailure(error, job.attempt)) {
      await aiQuota.release({ userId: job.userId, fn: "collections", day: quotaDay(stored.createdAt) });
    }
    throw error;
  }
}
