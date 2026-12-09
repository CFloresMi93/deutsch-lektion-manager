// The `sentences` job (specs/frases.md "Trabajo sentences"): senses with fewer
// than SENTENCES_MIN sentences are queued in batches of SENTENCES_BATCH; each job
// makes one AI call for its batch, validates every sentence and keeps the valid
// ones (no retry: a sense that still lacks sentences is queued again later).
// Ceilings: SENTENCES_MAX per sense, MAX_SENTENCES in total and nothing new near
// the database limit. Idempotent: a rerun only asks for what is still missing.
import { SENTENCES_MAX, SENTENCES_MIN, MAX_SENTENCES } from "../ai/config";
import { AiBadResponseError, runAiFunction } from "../ai/functions";
import { JobFailedError, jobHandlers, type JobContext } from "../ai/jobs/registry";
import { aiJobsStore } from "../ai/jobs/store";
import { jobWorker } from "../ai/jobs/worker";
import type { SentencesOutput } from "../ai/schemas/sentences";
import { toSentenceDraft } from "../ai/schemas/sentences";
import { sentencesAiFunction } from "../ai/sentences";
import { isDatabaseNearLimit } from "../ai/storage";
import { validateSentence } from "../ai/validate/sentence";
import { runInTransaction } from "../lib/client";
import { logger } from "../lib/logger";
import { sentenceBank, type SentenceRequest } from "./sentence-bank";

export const SENTENCES_JOB_KIND = "sentences";

/** Senses per AI call. */
export const SENTENCES_BATCH = 10;

export type SentencesJobPayload = { senseIds: string[] };
export type SentencesJobResult = { created: number; stopped: boolean };

/** Bank ceilings, read at run time so tests can lower them. */
export const sentenceLimits = { perSense: SENTENCES_MAX, total: MAX_SENTENCES };

const AI_FAILED = "AI_FAILED";

function chunks<T>(values: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < values.length; i += size) result.push(values.slice(i, i + size));
  return result;
}

/** Senses already waiting in a queued or running `sentences` job. */
async function queuedSenseIds(): Promise<Set<string>> {
  const payloads = (await aiJobsStore.pendingPayloads(SENTENCES_JOB_KIND)) as Partial<SentencesJobPayload>[];
  return new Set(payloads.flatMap((payload) => payload.senseIds ?? []));
}

/** Sentences each sense still lacks to reach SENTENCES_MIN (only those that lack some). */
async function missingBySense(senseIds: readonly string[]): Promise<Map<string, number>> {
  const counts = await sentenceBank.countBySense(senseIds);
  const missing = new Map<string, number>();
  for (const [id, n] of counts) if (n < SENTENCES_MIN) missing.set(id, SENTENCES_MIN - n);
  return missing;
}

/**
 * Queues `sentences` jobs (batches of SENTENCES_BATCH) for the senses with fewer
 * than SENTENCES_MIN sentences that no pending job has yet. Inside a transaction
 * the jobs commit with it. Returns the senses queued.
 */
export async function enqueueSentences(senseIds: readonly string[]): Promise<string[]> {
  const unique = [...new Set(senseIds)];
  const missing = await missingBySense(unique);
  const queued = await queuedSenseIds();
  const toQueue = unique.filter((id) => missing.has(id) && !queued.has(id));
  for (const batch of chunks(toQueue, SENTENCES_BATCH)) {
    const payload: SentencesJobPayload = { senseIds: batch };
    await jobWorker.enqueue(SENTENCES_JOB_KIND, payload);
  }
  return toQueue;
}

/** True when no new sentence may be generated (bank full or database near its limit). */
async function generationStopped(): Promise<boolean> {
  return (await sentenceBank.total()) >= sentenceLimits.total || (await isDatabaseNearLimit());
}

/** Validates and saves the sentences of one answer within the ceilings; returns how many were saved. */
async function saveSentences(output: SentencesOutput, requests: readonly SentenceRequest[]): Promise<number> {
  return await runInTransaction(async () => {
    const byId = new Map(requests.map((request) => [request.senseId, request]));
    const counts = await sentenceBank.countBySense([...byId.keys()]);
    const missing = new Map([...counts].map(([id, n]) => [id, SENTENCES_MIN - n]));
    let total = await sentenceBank.total();
    let created = 0;

    for (const generated of output.sentences) {
      const request = byId.get(generated.senseId);
      if (!request || (missing.get(request.senseId) ?? 0) <= 0) continue;
      if (total >= sentenceLimits.total) break;

      const result = validateSentence(toSentenceDraft(generated), request.requested);
      const errors = result.ok ? [] : result.errors;
      if (result.ok) {
        const { senseIds } = result.sentence;
        // Only senses of this batch: the AI knows no other ids
        if (senseIds.some((id) => !byId.has(id))) errors.push("senseIds has a sense outside the batch");
        else if (senseIds.some((id) => (counts.get(id) ?? 0) >= sentenceLimits.perSense)) {
          errors.push(`a sense already has ${sentenceLimits.perSense} sentences`);
        }
      }
      if (!result.ok || errors.length > 0) {
        logger.warn({ senseId: request.senseId, de: generated.de, errors }, "Generated sentence discarded");
        continue;
      }

      await sentenceBank.insert(result.sentence);
      for (const id of result.sentence.senseIds) counts.set(id, (counts.get(id) ?? 0) + 1);
      missing.set(request.senseId, missing.get(request.senseId)! - 1);
      total++;
      created++;
    }
    return created;
  });
}

export async function runSentencesJob(job: JobContext<SentencesJobPayload>): Promise<SentencesJobResult> {
  if (await generationStopped()) return { created: 0, stopped: true };

  const missing = await missingBySense(job.payload.senseIds ?? []);
  const requests = await sentenceBank.requests([...missing.keys()], missing);
  if (requests.length === 0) return { created: 0, stopped: false };

  let output: SentencesOutput;
  try {
    output = (await runAiFunction(sentencesAiFunction, { senses: requests.map((request) => request.prompt) }, null)).value;
  } catch (error) {
    // Two answers that do not fit the schema: the senses stay pending for a later request
    if (error instanceof AiBadResponseError) throw new JobFailedError(AI_FAILED);
    throw error;
  }
  return { created: await saveSentences(output, requests), stopped: false };
}

jobHandlers.register(SENTENCES_JOB_KIND, runSentencesJob);
