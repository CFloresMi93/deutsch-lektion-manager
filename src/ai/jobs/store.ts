// Database access of the job queue (`ai_jobs`, specs/ia-control.md). Every time
// comes from the caller (`clock.now()`), never from SQL `now()`, so tests can
// simulate it. Updates after a run only touch the job if it is still the run that
// claimed it (same `attempts` and `running`), so a stale run never overwrites a newer one.
import { and, eq, inArray, lte, or, sql } from "drizzle-orm";
import { aiJobs } from "../../db/_index";
import { db } from "../../lib/client";
import { JOB_LOCK_MS } from "../config";

export type AiJob = typeof aiJobs.$inferSelect;

/** What identifies one claimed run of a job. */
export type ClaimedRun = Pick<AiJob, "id" | "attempts">;

const isClaimedRun = (run: ClaimedRun) =>
  and(eq(aiJobs.id, run.id), eq(aiJobs.attempts, run.attempts), eq(aiJobs.status, "running"));

class AiJobsStore {
  async insert(job: { kind: string; payload: unknown; userId: string | null; now: Date }): Promise<string> {
    const [row] = await db
      .insert(aiJobs)
      .values({
        kind: job.kind,
        payload: job.payload,
        userId: job.userId,
        runAfter: job.now,
        createdAt: job.now,
        updatedAt: job.now,
      })
      .returning({ id: aiJobs.id });
    return row!.id;
  }

  /** Payloads of the jobs of `kind` still waiting or running. */
  async pendingPayloads(kind: string): Promise<unknown[]> {
    const rows = await db
      .select({ payload: aiJobs.payload })
      .from(aiJobs)
      .where(and(eq(aiJobs.kind, kind), inArray(aiJobs.status, ["queued", "running"])));
    return rows.map((row) => row.payload);
  }

  async get(id: string): Promise<AiJob | undefined> {
    const [row] = await db.select().from(aiJobs).where(eq(aiJobs.id, id));
    return row;
  }

  /**
   * Takes the next ready job in one statement: queued and due, or running with
   * its lock expired (the service stopped mid-run). Marks it running, locks it
   * for JOB_LOCK_MS and counts the attempt. SKIP LOCKED: a row another
   * transaction is claiming is left alone.
   */
  async claimNext(now: Date): Promise<AiJob | undefined> {
    const next = db
      .select({ id: aiJobs.id })
      .from(aiJobs)
      .where(
        or(
          and(eq(aiJobs.status, "queued"), lte(aiJobs.runAfter, now)),
          and(eq(aiJobs.status, "running"), lte(aiJobs.lockedUntil, now)),
        ),
      )
      .orderBy(aiJobs.runAfter, aiJobs.id)
      .limit(1)
      .for("update", { skipLocked: true });
    const [row] = await db
      .update(aiJobs)
      .set({
        status: "running",
        attempts: sql`${aiJobs.attempts} + 1`,
        lockedUntil: new Date(now.getTime() + JOB_LOCK_MS),
        updatedAt: now,
      })
      .where(inArray(aiJobs.id, next))
      .returning();
    return row;
  }

  async complete(run: ClaimedRun, result: unknown, now: Date): Promise<void> {
    await db
      .update(aiJobs)
      .set({ status: "done", result, error: null, lockedUntil: null, updatedAt: now })
      .where(isClaimedRun(run));
  }

  /**
   * Stores a handler's result before the job ends, so a handler can record its
   * effect in the same transaction that makes it (idempotent reruns).
   */
  async saveResult(id: string, result: unknown, now: Date): Promise<void> {
    await db.update(aiJobs).set({ result, updatedAt: now }).where(eq(aiJobs.id, id));
  }

  /** Back to the queue after a failed attempt. */
  async retry(run: ClaimedRun, error: string, runAfter: Date, now: Date): Promise<void> {
    await db
      .update(aiJobs)
      .set({ status: "queued", error, runAfter, lockedUntil: null, updatedAt: now })
      .where(isClaimedRun(run));
  }

  /** Back to the queue without spending the attempt (AI brake active). */
  async defer(run: ClaimedRun, runAfter: Date, now: Date): Promise<void> {
    await db
      .update(aiJobs)
      .set({ status: "queued", attempts: sql`${aiJobs.attempts} - 1`, runAfter, lockedUntil: null, updatedAt: now })
      .where(isClaimedRun(run));
  }

  async fail(run: ClaimedRun, error: string, now: Date): Promise<void> {
    await db
      .update(aiJobs)
      .set({ status: "failed", error, lockedUntil: null, updatedAt: now })
      .where(isClaimedRun(run));
  }

  /** When the next job becomes ready: earliest queued `run_after` or running `locked_until`. */
  async nextReadyAt(): Promise<Date | undefined> {
    const [row] = await db
      .select({
        at: sql<string | null>`min(case when ${aiJobs.status} = 'queued' then ${aiJobs.runAfter} else ${aiJobs.lockedUntil} end)`,
      })
      .from(aiJobs)
      .where(inArray(aiJobs.status, ["queued", "running"]));
    return row?.at ? new Date(row.at) : undefined;
  }
}

export const aiJobsStore = new AiJobsStore();
