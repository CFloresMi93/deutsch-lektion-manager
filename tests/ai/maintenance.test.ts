// Startup maintenance (specs/ia-control.md AC-IA-09) with a simulated clock.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { aiCache, aiJobs, aiUsage, maintenanceRuns } from "../../src/db/_index";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { AI_CACHE_MAX_ROWS } from "../../src/ai/config";
import { Maintenance } from "../../src/ai/maintenance";
import { currentClient, useFreshDatabase } from "../support/pglite-client";
import { createUser } from "../support/auth";

const NOW = new Date("2026-12-08T22:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const daysAgo = (d: number) => hoursAgo(d * 24);

let userId: string;
let maintenance: Maintenance;

async function seed() {
  await db.insert(aiUsage).values([
    { userId, day: "2026-11-28", function: "chat", count: 3 }, // 10 days ago
    { userId, day: "2026-12-07", function: "chat", count: 1 }, // yesterday
  ]);
  const job = (status: "done" | "failed" | "queued", updatedAt: Date) => ({
    kind: "test", status, payload: {}, userId, createdAt: updatedAt, updatedAt, runAfter: updatedAt,
  });
  await db.insert(aiJobs).values([
    job("done", daysAgo(8)),
    job("failed", daysAgo(9)),
    job("queued", daysAgo(10)), // unfinished: kept
    job("done", daysAgo(2)),
  ]);
  // AI_CACHE_MAX_ROWS + 5 rows: the 5 least used must go
  await currentClient().query(
    `insert into ai_cache (key, function, response, hits)
     select 'k' || i, 'chat', '{}'::jsonb, i from generate_series(1, $1::int) as i`,
    [AI_CACHE_MAX_ROWS + 5],
  );
}

beforeEach(async () => {
  await useFreshDatabase();
  userId = (await createUser()).user.id;
  maintenance = new Maintenance();
  clock.now = () => NOW;
  await seed();
});
afterEach(() => clock.reset());

const count = (table: Parameters<typeof db.$count>[0]) => db.$count(table);

describe("startup maintenance", () => {
  test("last run 25 h ago: deletes old usage and finished jobs, trims the cache and records the run", async () => {
    await db.insert(maintenanceRuns).values({ ranAt: hoursAgo(25) });
    const hook: Date[] = [];
    maintenance.registerCleanup("orphanSentences", async (now) => { hook.push(now); return 2; });

    const summary = await maintenance.runIfDue();

    expect(summary).toEqual({ aiUsage: 1, aiJobs: 2, aiCache: 5, orphanSentences: 2 });
    expect((await db.select({ day: aiUsage.day }).from(aiUsage)).map((r) => r.day)).toEqual(["2026-12-07"]);
    expect((await db.select({ status: aiJobs.status }).from(aiJobs)).map((r) => r.status).sort()).toEqual(["done", "queued"]);
    expect(await count(aiCache)).toBe(AI_CACHE_MAX_ROWS);
    const minHits = await currentClient().query<{ min: number }>("select min(hits) as min from ai_cache");
    expect(minHits.rows[0]!.min).toBe(6);
    expect(hook).toEqual([NOW]);
    const runs = await db.select().from(maintenanceRuns);
    expect(runs.map((r) => r.ranAt.getTime()).sort()).toEqual([hoursAgo(25).getTime(), NOW.getTime()]);
  });

  test("last run 1 h ago: nothing runs", async () => {
    await db.insert(maintenanceRuns).values({ ranAt: hoursAgo(1) });
    let hookCalls = 0;
    maintenance.registerCleanup("orphanSentences", async () => ++hookCalls);

    expect(await maintenance.runIfDue()).toBeUndefined();

    expect(await count(aiUsage)).toBe(2);
    expect(await count(aiJobs)).toBe(4);
    expect(await count(aiCache)).toBe(AI_CACHE_MAX_ROWS + 5);
    expect(hookCalls).toBe(0);
    expect(await count(maintenanceRuns)).toBe(1);
  });

  test("never run before: runs", async () => {
    expect(await maintenance.runIfDue()).toMatchObject({ aiUsage: 1, aiJobs: 2, aiCache: 5 });
    expect(await db.$count(maintenanceRuns)).toBe(1);
  });

  test("a failing hook is recorded and the other steps still run", async () => {
    maintenance.registerCleanup("broken", async () => { throw new Error("boom"); });
    maintenance.registerCleanup("after", async () => 1);

    const summary = await maintenance.runIfDue();

    expect(summary).toMatchObject({ aiCache: 5, broken: "error: boom", after: 1 });
    expect(await db.$count(maintenanceRuns)).toBe(1);
  });

  test("a hook name is registered once", () => {
    maintenance.registerCleanup("x", async () => 0);
    expect(() => maintenance.registerCleanup("x", async () => 0)).toThrow();
  });
});
