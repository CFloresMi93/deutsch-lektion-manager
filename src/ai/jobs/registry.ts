// Job kinds as data (specs/ia-control.md): each kind registers one idempotent
// handler; adding a kind never touches the worker.

/** What a handler sees of its job. */
export type JobContext<P = unknown> = {
  id: string;
  userId: string | null;
  payload: P;
  /** Attempt being run, from 1. */
  attempt: number;
};

/**
 * Runs one job and returns its `result` (stored as jsonb). Must be idempotent:
 * running it again after a crash must not duplicate anything. Throwing counts as
 * a failed attempt; `AiUnavailableError` defers the job without spending one.
 */
export type JobHandler<P = any> = (job: JobContext<P>) => Promise<unknown>;

export class JobRegistry {
  private readonly handlers = new Map<string, JobHandler>();

  register<P>(kind: string, handler: JobHandler<P>): void {
    if (this.handlers.has(kind)) throw new Error(`Job kind already registered: ${kind}`);
    this.handlers.set(kind, handler);
  }

  get(kind: string): JobHandler | undefined {
    return this.handlers.get(kind);
  }
}

/** The registry of the app's job kinds. */
export const jobHandlers = new JobRegistry();
