// The `sentences` job (specs/frases.md "Trabajo sentences"): senses with fewer
// than SENTENCES_MIN sentences are queued in batches of SENTENCES_BATCH; each job
// makes one AI call for its batch, validates every sentence and keeps the valid
// ones (no retry: a sense that still lacks sentences is queued again later).
// Ceilings: SENTENCES_MAX per sense, MAX_SENTENCES in total and nothing new near
// the database limit. Idempotent: a rerun only asks for what is still missing.
// The `sentence-rotation` job replaces sentences served too often (same file:
// same prompt and validation).
import { MAX_SENTENCES, SENTENCE_ROTATE_AFTER, SENTENCES_MAX, SENTENCES_MIN } from "../ai/config";
import { AiBadResponseError, runAiFunction } from "../ai/functions";
import { JobFailedError, jobHandlers, type JobContext } from "../ai/jobs/registry";
import { aiJobsStore } from "../ai/jobs/store";
import { jobWorker } from "../ai/jobs/worker";
import type { GeneratedSentence, SentencesOutput } from "../ai/schemas/sentences";
import { toSentenceDraft } from "../ai/schemas/sentences";
import { sentencesAiFunction } from "../ai/sentences";
import { isDatabaseNearLimit } from "../ai/storage";
import { validateSentence, type ValidSentence } from "../ai/validate/sentence";
import { runInTransaction } from "../lib/client";
import { logger } from "../lib/logger";
import { sentenceBank, type SentenceRequest, type ServedSentence } from "./sentence-bank";

export const SENTENCES_JOB_KIND = "sentences";

/** Senses per AI call. */
export const SENTENCES_BATCH = 10;

export type SentencesJobPayload = { senseIds: string[] };
export type SentencesJobResult = { created: number; stopped: boolean };

export const SENTENCE_ROTATION_JOB_KIND = "sentence-rotation";

export type SentenceRotationPayload = { sentenceIds: string[] };
export type SentenceRotationResult = { replaced: number };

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

/**
 * Validates one generated sentence for `request`: the deterministic rules, only
 * senses of this batch and no sense above the per-sense ceiling (`countOf` gives
 * the sentences each sense would have without the new one). Logs and returns
 * null when it is discarded.
 */
function acceptGenerated(
  generated: GeneratedSentence,
  request: SentenceRequest,
  batch: ReadonlyMap<string, SentenceRequest>,
  countOf: (senseId: string) => number,
): ValidSentence | null {
  const result = validateSentence(toSentenceDraft(generated), request.requested);
  const errors = result.ok ? [] : result.errors;
  if (result.ok) {
    const { senseIds } = result.sentence;
    // Only senses of this batch: the AI knows no other ids
    if (senseIds.some((id) => !batch.has(id))) errors.push("senseIds has a sense outside the batch");
    else if (senseIds.some((id) => countOf(id) >= sentenceLimits.perSense)) {
      errors.push(`a sense already has ${sentenceLimits.perSense} sentences`);
    }
  }
  if (!result.ok || errors.length > 0) {
    logger.warn({ senseId: request.senseId, de: generated.de, errors }, "Generated sentence discarded");
    return null;
  }
  return result.sentence;
}

/** Asks the AI for the sentences of `requests`; two broken answers fail the job (AI_FAILED). */
async function generate(requests: readonly SentenceRequest[]): Promise<SentencesOutput> {
  try {
    return (await runAiFunction(sentencesAiFunction, { senses: requests.map((request) => request.prompt) }, null)).value;
  } catch (error) {
    // Two answers that do not fit the schema: the senses stay pending for a later request
    if (error instanceof AiBadResponseError) throw new JobFailedError(AI_FAILED);
    throw error;
  }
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

      const sentence = acceptGenerated(generated, request, byId, (id) => counts.get(id) ?? 0);
      if (!sentence) continue;

      await sentenceBank.insert(sentence);
      for (const id of sentence.senseIds) counts.set(id, (counts.get(id) ?? 0) + 1);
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

  return { created: await saveSentences(await generate(requests), requests), stopped: false };
}

//#region Rotation (specs/frases.md "Rotación sin crecer")

/**
 * Queues the replacement of the given sentences (served more than
 * SENTENCE_ROTATE_AFTER times), in batches of SENTENCES_BATCH, skipping those a
 * pending job already has. Returns the sentences queued.
 */
export async function enqueueRotation(sentenceIds: readonly string[]): Promise<string[]> {
  const payloads = (await aiJobsStore.pendingPayloads(SENTENCE_ROTATION_JOB_KIND)) as Partial<SentenceRotationPayload>[];
  const queued = new Set(payloads.flatMap((payload) => payload.sentenceIds ?? []));
  const toQueue = [...new Set(sentenceIds)].filter((id) => !queued.has(id));
  for (const batch of chunks(toQueue, SENTENCES_BATCH)) {
    const payload: SentenceRotationPayload = { sentenceIds: batch };
    await jobWorker.enqueue(SENTENCE_ROTATION_JOB_KIND, payload);
  }
  return toQueue;
}

/** The sense a worn sentence is replaced for: the one of its senses with the fewest sentences. */
function rotationSense(sentence: ServedSentence, counts: ReadonlyMap<string, number>): string | undefined {
  return [...sentence.senseIds].sort((a, b) => (counts.get(a) ?? 0) - (counts.get(b) ?? 0) || a.localeCompare(b))[0];
}

/**
 * Replaces each worn sentence by a new valid one of its sense, in one
 * transaction: the new one is saved and the old one deleted only when the new
 * one passes the validation, so the sense keeps its number of sentences.
 */
async function replaceSentences(
  output: SentencesOutput,
  requests: readonly SentenceRequest[],
  worn: ReadonlyMap<string, ServedSentence[]>,
): Promise<number> {
  return await runInTransaction(async () => {
    const byId = new Map(requests.map((request) => [request.senseId, request]));
    const waiting = new Map([...worn].map(([senseId, list]) => [senseId, [...list]]));
    const counts = await sentenceBank.countBySense([...byId.keys()]);
    let replaced = 0;

    for (const generated of output.sentences) {
      const request = byId.get(generated.senseId);
      const old = waiting.get(generated.senseId)?.[0];
      if (!request || !old) continue;

      // Ceiling counted as if the old sentence were already gone
      const without = (id: string) => (counts.get(id) ?? 0) - (old.senseIds.includes(id) ? 1 : 0);
      const sentence = acceptGenerated(generated, request, byId, without);
      if (!sentence) continue;

      await sentenceBank.insert(sentence);
      await sentenceBank.remove(old.id);
      for (const id of old.senseIds) counts.set(id, (counts.get(id) ?? 0) - 1);
      for (const id of sentence.senseIds) counts.set(id, (counts.get(id) ?? 0) + 1);
      waiting.get(generated.senseId)!.shift();
      replaced++;
    }
    return replaced;
  });
}

/**
 * Handler of `sentence-rotation`: the ceilings on new sentences do not apply (a
 * replacement does not grow the bank). Idempotent: sentences already replaced
 * are gone and are skipped on a rerun.
 */
export async function runRotationJob(job: JobContext<SentenceRotationPayload>): Promise<SentenceRotationResult> {
  const sentences = await sentenceBank.findServedOver(job.payload.sentenceIds ?? [], SENTENCE_ROTATE_AFTER);
  const counts = await sentenceBank.countBySense([...new Set(sentences.flatMap((sentence) => sentence.senseIds))]);
  const worn = new Map<string, ServedSentence[]>();
  for (const sentence of sentences) {
    const senseId = rotationSense(sentence, counts);
    if (senseId) worn.set(senseId, [...(worn.get(senseId) ?? []), sentence]);
  }
  const asked = new Map([...worn].map(([senseId, list]) => [senseId, list.length]));
  const requests = await sentenceBank.requests([...asked.keys()], asked);
  if (requests.length === 0) return { replaced: 0 };

  return { replaced: await replaceSentences(await generate(requests), requests, worn) };
}

//#endregion

jobHandlers.register(SENTENCES_JOB_KIND, runSentencesJob);
jobHandlers.register(SENTENCE_ROTATION_JOB_KIND, runRotationJob);
