// In-process job worker without polling (specs/ia-control.md): it wakes up when a
// job is enqueued, at startup and on a single timer set for the next job that
// becomes ready; with nothing pending it stops and never touches the database.
import { afterCommit, outsideTransaction } from "../../lib/client";
import { clock } from "../../lib/clock";
import { logger } from "../../lib/logger";
import { errorMessage } from "../../lib/utils";
import { AiUnavailableError } from "../brake";
import { JOB_MAX_ATTEMPTS, JOB_RETRY_DELAYS_MS } from "../config";
import { nextQuotaReset } from "../reset-time";
import { JobFailedError, jobHandlers, type JobRegistry } from "./registry";
import { aiJobsStore, type AiJob } from "./store";

/** Timer functions, injectable so tests can move time by hand. */
export type JobTimers = {
  set(callback: () => void, delayMs: number): unknown;
  clear(handle: unknown): void;
};

const systemTimers: JobTimers = {
  set: (callback, delayMs) => setTimeout(callback, delayMs).unref(),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** Longest delay setTimeout accepts; a later job is re-checked when it fires. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/** Error stored for jobs that cannot run at all. */
export const JOB_UNKNOWN_KIND = "UNKNOWN_JOB_KIND";
export const JOB_LOCK_EXPIRED = "LOCK_EXPIRED";

export class JobWorker {
  private draining: Promise<void> | undefined;
  private wakeAgain = false;
  private timer: unknown;

  constructor(
    private readonly handlers: JobRegistry = jobHandlers,
    private readonly timers: JobTimers = systemTimers,
  ) {}

  /**
   * Stores a job and wakes the worker. Inside a transaction the job is part of it
   * and the worker wakes once it commits (a rolled-back job never existed).
   */
  async enqueue(kind: string, payload: unknown, userId: string | null = null): Promise<string> {
    const id = await aiJobsStore.insert({ kind, payload, userId, now: clock.now() });
    afterCommit(() => void this.wake());
    return id;
  }

  /**
   * Runs every ready job, then sets one timer for the next one (or none).
   * Detached from any request transaction. Resolves when the worker is idle again.
   */
  wake(): Promise<void> {
    if (this.draining) {
      this.wakeAgain = true;
      return this.draining;
    }
    this.draining = outsideTransaction(() => this.drain());
    return this.draining;
  }

  /** Resolves when the current run (if any) ends. */
  idle(): Promise<void> {
    return this.draining ?? Promise.resolve();
  }

  /** Cancels the pending timer (tests, shutdown). */
  stop(): void {
    if (this.timer !== undefined) this.timers.clear(this.timer);
    this.timer = undefined;
  }

  private async drain(): Promise<void> {
    try {
      do {
        this.wakeAgain = false;
        this.stop();
        while (await this.runNext()) {
          // one job at a time until none is ready
        }
        await this.scheduleNext();
      } while (this.wakeAgain);
    } catch (error) {
      // Database unreachable: the next enqueue or restart wakes the worker again
      logger.error({ error }, "Job worker stopped");
    } finally {
      this.draining = undefined;
    }
  }

  private async scheduleNext(): Promise<void> {
    const readyAt = await aiJobsStore.nextReadyAt();
    if (!readyAt) return;
    const delay = Math.min(Math.max(readyAt.getTime() - clock.now().getTime(), 0), MAX_TIMER_MS);
    this.timer = this.timers.set(() => {
      this.timer = undefined;
      void this.wake();
    }, delay);
  }

  /** Claims and runs one job; false when none is ready. */
  private async runNext(): Promise<boolean> {
    const job = await aiJobsStore.claimNext(clock.now());
    if (!job) return false;
    await this.run(job);
    return true;
  }

  private async run(job: AiJob): Promise<void> {
    const handler = this.handlers.get(job.kind);
    if (!handler) {
      await aiJobsStore.fail(job, JOB_UNKNOWN_KIND, clock.now());
      return;
    }
    // A run that crashed the service on its last attempt is not tried again
    if (job.attempts > JOB_MAX_ATTEMPTS) {
      await aiJobsStore.fail(job, job.error ?? JOB_LOCK_EXPIRED, clock.now());
      return;
    }
    try {
      const result = await handler({ id: job.id, userId: job.userId, payload: job.payload, attempt: job.attempts });
      await aiJobsStore.complete(job, result ?? null, clock.now());
    } catch (error) {
      const now = clock.now();
      if (error instanceof AiUnavailableError) {
        await aiJobsStore.defer(job, nextQuotaReset(now), now);
      } else if (error instanceof JobFailedError) {
        logger.warn({ jobId: job.id, kind: job.kind, error: error.code }, "Job failed for good");
        await aiJobsStore.fail(job, error.code, now);
      } else if (job.attempts >= JOB_MAX_ATTEMPTS) {
        logger.warn({ jobId: job.id, kind: job.kind, error: errorMessage(error) }, "Job failed for good");
        await aiJobsStore.fail(job, errorMessage(error), now);
      } else {
        const delay = JOB_RETRY_DELAYS_MS[job.attempts - 1]!;
        await aiJobsStore.retry(job, errorMessage(error), new Date(now.getTime() + delay), now);
      }
    }
  }
}

/** The app's worker, started once at boot (index.ts) and woken by every enqueue. */
export const jobWorker = new JobWorker();
