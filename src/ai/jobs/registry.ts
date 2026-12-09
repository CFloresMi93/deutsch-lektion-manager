// Job kinds as data (specs/ia-control.md): each kind registers one idempotent
// handler; adding a kind never touches the worker.

/**
 * Thrown by a handler to end its job as `failed` right away with `code` as its
 * error (no further attempts): the outcome is final, retrying cannot change it.
 */
export class JobFailedError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "JobFailedError";
  }
}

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
 * a failed attempt; `AiUnavailableError` defers the job without spending one and
 * `JobFailedError` fails it for good.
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
