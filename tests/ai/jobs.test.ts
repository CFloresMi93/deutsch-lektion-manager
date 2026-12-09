// Job queue in PostgreSQL (specs/ia-control.md AC-IA-05..08) with a simulated
// clock and hand-driven timers: time only moves when the test says so.
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { aiJobs } from "../../src/db/_index";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { aiBrakeState } from "../../src/ai/brake";
import { geminiClient } from "../../src/ai/client";
import { JOB_LOCK_MS } from "../../src/ai/config";
import { JobFailedError, JobRegistry, type JobHandler } from "../../src/ai/jobs/registry";
import { aiJobsStore } from "../../src/ai/jobs/store";
import { JobWorker, type JobTimers } from "../../src/ai/jobs/worker";
import { useFreshDatabase } from "../support/pglite-client";
import { fakeGemini } from "../support/fake-gemini";

const START = Date.parse("2026-12-08T22:00:00Z");
const QUOTA_RESET = "2026-12-09T08:00:00.000Z";

let nowMs = START;

/** Timers that fire only when `advance()` moves the simulated clock past them. */
class ManualTimers implements JobTimers {
  pending = new Map<number, { at: number; callback: () => void }>();
  private nextId = 1;

  set(callback: () => void, delayMs: number) {
    const id = this.nextId++;
    this.pending.set(id, { at: nowMs + delayMs, callback });
    return id;
  }

  clear(handle: unknown) {
    this.pending.delete(handle as number);
  }

  nextAt(): number | undefined {
    const times = [...this.pending.values()].map((t) => t.at);
    return times.length ? Math.min(...times) : undefined;
  }
}

let timers: ManualTimers;
let registry: JobRegistry;
let worker: JobWorker;

/** Moves the simulated clock by `ms`, firing due timers in order and waiting for the worker. */
async function advance(ms: number) {
  const target = nowMs + ms;
  for (;;) {
    const due = [...timers.pending.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
    if (!due) break;
    timers.pending.delete(due[0]);
    nowMs = Math.max(nowMs, due[1].at);
    due[1].callback();
    await worker.idle();
  }
  nowMs = target;
}

const job = async (id: string) => (await aiJobsStore.get(id))!;

beforeEach(async () => {
  await useFreshDatabase();
  nowMs = START;
  clock.now = () => new Date(nowMs);
  timers = new ManualTimers();
  registry = new JobRegistry();
  worker = new JobWorker(registry, timers);
});

afterEach(() => {
  worker.stop();
  clock.reset();
  fakeGemini.reset();
});

describe("AC-IA-05: no polling", () => {
  test("an enqueued job runs without being asked again", async () => {
    registry.register<{ word: string }>("echo", async ({ payload }) => ({ echoed: payload.word }));
    const id = await worker.enqueue("echo", { word: "Haus" });
    await worker.idle();
    const done = await job(id);
    expect(done.status).toBe("done");
    expect(done.attempts).toBe(1);
    expect(done.result).toEqual({ echoed: "Haus" });
    expect(done.lockedUntil).toBeNull();
    expect(timers.pending.size).toBe(0);
  });

  test("with the queue empty no query reaches ai_jobs during 10 s", async () => {
    registry.register("echo", async () => null);
    await worker.enqueue("echo", {});
    await worker.idle();

    const methods = ["insert", "get", "claimNext", "complete", "retry", "defer", "fail", "nextReadyAt"] as const;
    const spies = methods.map((m) => spyOn(aiJobsStore, m));
    const selectSpy = spyOn(db, "select");
    try {
      for (let s = 0; s < 10; s++) await advance(1000);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
      expect(selectSpy).not.toHaveBeenCalled();
      expect(timers.pending.size).toBe(0);
    } finally {
      for (const spy of spies) spy.mockRestore();
      selectSpy.mockRestore();
    }
  });

  test("a job enqueued for later runs on the single timer, not by polling", async () => {
    registry.register("echo", async () => "ok");
    const id = await aiJobsStore.insert({ kind: "echo", payload: {}, userId: null, now: new Date(START + 60_000) });
    await worker.wake();
    expect(timers.pending.size).toBe(1);
    expect(timers.nextAt()).toBe(START + 60_000);
    expect((await job(id)).status).toBe("queued");

    const claim = spyOn(aiJobsStore, "claimNext");
    try {
      await advance(59_000);
      expect(claim).not.toHaveBeenCalled();
      await advance(1_000);
      expect((await job(id)).status).toBe("done");
    } finally {
      claim.mockRestore();
    }
  });
});

describe("AC-IA-06: retries", () => {
  test("fails twice, succeeds on the third attempt: done with attempts = 3", async () => {
    let calls = 0;
    registry.register("flaky", async ({ attempt }) => {
      calls++;
      if (attempt < 3) throw new Error(`boom ${attempt}`);
      return { ok: true };
    });
    const id = await worker.enqueue("flaky", {});
    await worker.idle();

    let row = await job(id);
    expect(row.status).toBe("queued");
    expect(row.attempts).toBe(1);
    expect(row.error).toBe("boom 1");
    expect(row.runAfter.getTime()).toBe(START + 30_000);
    expect(timers.nextAt()).toBe(START + 30_000);

    await advance(30_000);
    row = await job(id);
    expect(row.attempts).toBe(2);
    expect(row.runAfter.getTime()).toBe(START + 30_000 + 120_000);

    await advance(120_000);
    row = await job(id);
    expect(row.status).toBe("done");
    expect(row.attempts).toBe(3);
    expect(row.result).toEqual({ ok: true });
    expect(row.error).toBeNull();
    expect(calls).toBe(3);
    expect(timers.pending.size).toBe(0);
  });

  test("fails three times: failed with its error, no more timers", async () => {
    registry.register("broken", async ({ attempt }) => {
      throw new Error(`broken ${attempt}`);
    });
    const id = await worker.enqueue("broken", {});
    await worker.idle();
    await advance(30_000);
    await advance(120_000);

    const row = await job(id);
    expect(row.status).toBe("failed");
    expect(row.attempts).toBe(3);
    expect(row.error).toBe("broken 3");
    expect(timers.pending.size).toBe(0);
    await advance(10 * 60_000);
    expect((await job(id)).attempts).toBe(3);
  });

  test("a JobFailedError fails the job at once with its code, without retries", async () => {
    registry.register("final", async () => {
      throw new JobFailedError("NO_VALID_WORDS");
    });
    const id = await worker.enqueue("final", {});
    await worker.idle();
    const row = await job(id);
    expect(row.status).toBe("failed");
    expect(row.attempts).toBe(1);
    expect(row.error).toBe("NO_VALID_WORDS");
    expect(timers.pending.size).toBe(0);
  });

  test("an unknown kind fails at once", async () => {
    const id = await worker.enqueue("nobody", {});
    await worker.idle();
    const row = await job(id);
    expect(row.status).toBe("failed");
    expect(row.error).toBe("UNKNOWN_JOB_KIND");
  });
});

describe("AC-IA-07: crash recovery", () => {
  async function insertRunning(lockedUntil: number) {
    const [row] = await db
      .insert(aiJobs)
      .values({
        kind: "tally",
        payload: { key: "a" },
        status: "running",
        attempts: 1,
        lockedUntil: new Date(lockedUntil),
        runAfter: new Date(lockedUntil - JOB_LOCK_MS),
      })
      .returning({ id: aiJobs.id });
    return row!.id;
  }

  /** Idempotent handler: one tally per key, however many times it runs. */
  function registerTally() {
    const tallies = new Map<string, number>();
    let runs = 0;
    registry.register<{ key: string }>("tally", async ({ payload }) => {
      runs++;
      if (!tallies.has(payload.key)) tallies.set(payload.key, tallies.size + 1);
      return { tally: tallies.get(payload.key) };
    });
    return { tallies, runs: () => runs };
  }

  test("a running job with an expired lock is taken again at startup and ends done once", async () => {
    const { tallies, runs } = registerTally();
    const id = await insertRunning(START - 1_000);

    await worker.wake();

    const row = await job(id);
    expect(row.status).toBe("done");
    expect(row.attempts).toBe(2);
    expect(row.result).toEqual({ tally: 1 });
    expect(runs()).toBe(1);
    expect(tallies.size).toBe(1);
    const all = await db.select().from(aiJobs);
    expect(all).toHaveLength(1);
  });

  test("a lock still ahead at startup sets the timer for its expiry", async () => {
    const { runs } = registerTally();
    const id = await insertRunning(START + 2 * 60_000);

    await worker.wake();
    expect((await job(id)).status).toBe("running");
    expect(timers.nextAt()).toBe(START + 2 * 60_000);

    await advance(2 * 60_000);
    expect((await job(id)).status).toBe("done");
    expect(runs()).toBe(1);
  });

  test("a stale run cannot overwrite the run that took the job over", async () => {
    registerTally();
    const id = await insertRunning(START - 1_000);
    const stale = { id, attempts: 1 };
    await worker.wake();
    await aiJobsStore.fail(stale, "late", new Date(nowMs));
    const row = await job(id);
    expect(row.status).toBe("done");
    expect(row.error).toBeNull();
  });
});

describe("AC-IA-08: global AI brake", () => {
  test("an AI job goes back to queued at the quota reset without spending an attempt", async () => {
    registry.register("ai", async () => JSON.parse(await geminiClient.generateText("enrich", { contents: "Haus" })));
    await aiBrakeState.activate(new Date(START));

    const id = await worker.enqueue("ai", {});
    await worker.idle();

    let row = await job(id);
    expect(row.status).toBe("queued");
    expect(row.attempts).toBe(0);
    expect(row.runAfter.toISOString()).toBe(QUOTA_RESET);
    expect(row.lockedUntil).toBeNull();
    expect(fakeGemini.calls).toHaveLength(0);
    expect(timers.nextAt()).toBe(Date.parse(QUOTA_RESET));

    fakeGemini.respondWith({ word: "ein Haus" });
    await advance(Date.parse(QUOTA_RESET) - START);
    row = await job(id);
    expect(row.status).toBe("done");
    expect(row.attempts).toBe(1);
    expect(row.result).toEqual({ word: "ein Haus" });
    expect(fakeGemini.calls).toHaveLength(1);
  });
});
