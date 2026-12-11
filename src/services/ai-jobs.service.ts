// AI requests answered with a background job (specs/colecciones-ia.md):
// POST /ai/collections and POST /ai/collections/:id/expand accept the request and GET /ai/jobs/:id reports it.
import { aiBrakeState } from "../ai/brake";
import { jobHandlers } from "../ai/jobs/registry";
import { aiJobsStore, type AiJob } from "../ai/jobs/store";
import { jobWorker } from "../ai/jobs/worker";
import { aiQuota } from "../ai/quota";
import { AI_JOB_ERRORS, type AI_JOB_KINDS } from "../contract/values";
import { AppError, HTTP_STATUS } from "../lib/appError";
import type { AiCollectionInput, AiExpandInput } from "../validators/ai.validator";
import { collectionsService } from "./collections.service";
import { runCollectionJob } from "./collection-job";
import { runExpandJob } from "./expand-job";

type AiJobKind = (typeof AI_JOB_KINDS)[number];
type AiJobError = (typeof AI_JOB_ERRORS)[number];

/** Job kind that builds a collection with the AI (handler: specs/colecciones-ia.md). */
export const COLLECTION_JOB_KIND = "collection" satisfies AiJobKind;

/** Job kind that adds new senses to an own collection (handler: specs/colecciones-ia-ampliar.md). */
export const EXPAND_JOB_KIND = "expand" satisfies AiJobKind;

/** What the `expand` job receives. */
export type ExpandJobPayload = { collectionId: string; size: number; hint: string | null };

/** What a finished `expand` job stores as its result. */
export type ExpandJobResult = { collectionId: string; addedCount: number };

/** What the `collection` job receives. */
export type CollectionJobPayload = AiCollectionInput;

/** What a finished `collection` job stores as its result. */
export type CollectionJobResult = { collectionId: string; addedCount: number };

class AiJobNotFoundError extends AppError {
  constructor() {
    super("Job not found", HTTP_STATUS.NOT_FOUND, "NOT_FOUND");
  }
}

class ExpandCollectionNotFoundError extends AppError {
  constructor() {
    super("Collection not found", HTTP_STATUS.NOT_FOUND, "NOT_FOUND");
  }
}

const isPublicError = (error: string): error is AiJobError => (AI_JOB_ERRORS as readonly string[]).includes(error);

/**
 * `AiJob` of specs/api-v2.md: internal errors are reported as AI_FAILED;
 * `addedCount` only when done (null for older jobs that did not store it).
 */
function toAiJob(job: AiJob) {
  const result = job.result as Partial<CollectionJobResult> | null;
  // An expand job knows its collection from the moment it is accepted
  const payload = job.kind === EXPAND_JOB_KIND ? (job.payload as Partial<ExpandJobPayload> | null) : null;
  const error = job.status === "failed" ? (job.error && isPublicError(job.error) ? job.error : "AI_FAILED") : null;
  return {
    id: job.id,
    kind: job.kind as AiJobKind,
    status: job.status,
    collectionId: result?.collectionId ?? payload?.collectionId ?? null,
    addedCount: job.status === "done" && typeof result?.addedCount === "number" ? result.addedCount : null,
    error,
    createdAt: job.createdAt.toISOString(),
  };
}

class AiJobsService {
  /**
   * Brake (503), then one `collections` unit (429), then the job. Nothing is
   * queued when either check fails; the unit is given back if queuing fails.
   */
  async requestCollection(userId: string, input: AiCollectionInput): Promise<{ jobId: string }> {
    const payload: CollectionJobPayload = { topic: input.topic, text: input.text, size: input.size };
    return await this.enqueueCollectionsJob(userId, COLLECTION_JOB_KIND, payload);
  }

  /**
   * Someone else's or a missing collection is 404 NOT_FOUND before anything
   * else (no quota spent); then the same checks as requestCollection, sharing
   * the `collections` quota.
   */
  async requestExpand(userId: string, collectionId: string, input: AiExpandInput): Promise<{ jobId: string }> {
    if (!(await collectionsService.isOwned(userId, collectionId))) throw new ExpandCollectionNotFoundError();
    const payload: ExpandJobPayload = { collectionId, size: input.size, hint: input.hint };
    return await this.enqueueCollectionsJob(userId, EXPAND_JOB_KIND, payload);
  }

  private async enqueueCollectionsJob(userId: string, kind: AiJobKind, payload: unknown): Promise<{ jobId: string }> {
    await aiBrakeState.assertAvailable();
    const reservation = await aiQuota.reserve(userId, "collections");
    try {
      const jobId = await jobWorker.enqueue(kind, payload, userId);
      return { jobId };
    } catch (error) {
      await aiQuota.release(reservation);
      throw error;
    }
  }

  /** The user's job; someone else's or a missing one is NOT_FOUND. */
  async get(userId: string, id: string) {
    const job = await aiJobsStore.get(id);
    if (!job || job.userId !== userId) throw new AiJobNotFoundError();
    return toAiJob(job);
  }
}

export const aiJobsService = new AiJobsService();

jobHandlers.register(COLLECTION_JOB_KIND, runCollectionJob);
jobHandlers.register(EXPAND_JOB_KIND, runExpandJob);
