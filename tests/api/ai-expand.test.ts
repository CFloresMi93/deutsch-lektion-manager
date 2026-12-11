// POST /ai/collections/:id/expand (specs/colecciones-ia-ampliar.md AC-AMPLIAR-01, 02, 08)
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { aiBrake, aiJobs, aiUsage } from "../../src/db/_index";
import { DAILY_QUOTAS } from "../../src/ai/config";
import { nextQuotaReset, quotaDay } from "../../src/ai/reset-time";
import { aiQuota } from "../../src/ai/quota";
import { aiJobsStore } from "../../src/ai/jobs/store";
import { jobWorker } from "../../src/ai/jobs/worker";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection } from "../support/seed";
import { fakeGemini } from "../support/fake-gemini";
import { collectionAnswer, medicalEntries } from "../support/collection-ai";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

let anna: User;
let bruno: User;
let annasCollection: string;

const NOW = new Date("2026-12-08T09:00:00Z");
const MISSING_ID = "019b0000-0000-7000-8000-000000000000";

async function expand(user: User, collectionId: string, body: unknown) {
  const res = await apiRequest(`/ai/collections/${collectionId}/expand`, {
    method: "POST",
    headers: { ...user.headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

const collectionsUsed = async (user: User) => (await aiQuota.summary(user.user.id)).functions.collections.used;
const jobCount = async (user: User) =>
  (await db.select({ id: aiJobs.id }).from(aiJobs).where(eq(aiJobs.userId, user.user.id))).length;

async function spendCollectionsQuota(user: User) {
  await db
    .insert(aiUsage)
    .values({ userId: user.user.id, day: quotaDay(NOW), function: "collections", count: DAILY_QUOTAS.collections })
    .onConflictDoUpdate({
      target: [aiUsage.userId, aiUsage.day, aiUsage.function],
      set: { count: DAILY_QUOTAS.collections },
    });
}

const resetCollectionsQuota = (user: User) =>
  db.delete(aiUsage).where(and(eq(aiUsage.userId, user.user.id), eq(aiUsage.function, "collections")));

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
  bruno = await createUserWithApiKey("Bruno");
  annasCollection = (await createCollection(anna.user.id, "Beim Arzt", [])).id;
});

beforeEach(() => {
  clock.now = () => NOW;
  fakeGemini.reset();
  // Queued jobs run in the shared worker: no entries, so nothing is added
  fakeGemini.respondWith({ entries: [] });
});

afterEach(async () => {
  await jobWorker.idle();
  clock.reset();
  fakeGemini.reset();
  await db.delete(aiBrake);
});

describe("AC-AMPLIAR-01: POST /ai/collections/:id/expand validates and queues an expand job", () => {
  test("size 10 and hint null on an own collection answer 202 with the jobId (ai-expand-accepted.json)", async () => {
    const before = await collectionsUsed(anna);
    // apiRequest compares every key with specs/ejemplos-api/ai-expand-accepted.json
    const res = await expand(anna, annasCollection, { size: 10, hint: null });
    expect(res.status).toBe(202);
    expect(res.body.message).toBe("Job queued");

    const job = await aiJobsStore.get(res.body.data.jobId);
    expect(job?.kind).toBe("expand");
    expect(job?.userId).toBe(anna.user.id);
    expect(job?.payload).toEqual({ collectionId: annasCollection, size: 10, hint: null });
    expect(await collectionsUsed(anna)).toBe(before + 1);
  });

  test("the job reports its collectionId from the moment it is accepted", async () => {
    const id = await aiJobsStore.insert({
      kind: "expand",
      payload: { collectionId: annasCollection, size: 10, hint: null },
      userId: anna.user.id,
      now: NOW,
    });
    // Moved off `queued` so the shared worker never claims it
    await db.update(aiJobs).set({ status: "running", lockedUntil: nextQuotaReset(NOW) }).where(eq(aiJobs.id, id));
    const res = await apiRequest(`/ai/jobs/${id}`, { headers: anna.headers });
    const body = (await res.json()) as any;
    expect(body.data).toMatchObject({ kind: "expand", status: "running", collectionId: annasCollection, addedCount: null });
  });

  test("a hint is trimmed and kept; hint may be omitted", async () => {
    const res = await expand(anna, annasCollection, { size: 20, hint: "  más verbos  " });
    expect(res.status).toBe(202);
    expect((await aiJobsStore.get(res.body.data.jobId))?.payload).toEqual({ collectionId: annasCollection, size: 20, hint: "más verbos" });

    const omitted = await expand(anna, annasCollection, { size: 30 });
    expect(omitted.status).toBe(202);
    expect((await aiJobsStore.get(omitted.body.data.jobId))?.payload).toMatchObject({ size: 30, hint: null });
  });

  test.each([
    ["size 15", { size: 15, hint: null }],
    ["no size", { hint: null }],
    ["a hint of 2 characters", { size: 10, hint: "ab" }],
    ["a hint of 121 characters", { size: 10, hint: "a".repeat(121) }],
    ["an unknown field", { size: 10, hint: null, topic: "x" }],
  ])("%s answers 400 and queues nothing", async (_, body) => {
    const jobsBefore = await jobCount(anna);
    const used = await collectionsUsed(anna);
    const res = await expand(anna, annasCollection, body);
    expect(res.status).toBe(400);
    expect(await jobCount(anna)).toBe(jobsBefore);
    expect(await collectionsUsed(anna)).toBe(used);
  });

  test("a hint of 120 characters is accepted", async () => {
    expect((await expand(anna, annasCollection, { size: 10, hint: "a".repeat(120) })).status).toBe(202);
  });

  test("a malformed collection id answers 400", async () => {
    expect((await expand(anna, "not-a-uuid", { size: 10, hint: null })).status).toBe(400);
  });
});

describe("AC-AMPLIAR-02: someone else's or a missing collection", () => {
  test.each([
    ["someone else's", () => annasCollection],
    ["a missing", () => MISSING_ID],
  ])("%s collection answers 404 NOT_FOUND without queuing or spending quota", async (_, id) => {
    const jobsBefore = await jobCount(bruno);
    const used = await collectionsUsed(bruno);
    const res = await expand(bruno, id(), { size: 10, hint: null });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Collection not found", code: "NOT_FOUND" });
    expect(await jobCount(bruno)).toBe(jobsBefore);
    expect(await collectionsUsed(bruno)).toBe(used);
  });

  test("the 404 comes before the brake and the quota", async () => {
    await db.insert(aiBrake).values({ id: 1, unavailableUntil: nextQuotaReset(NOW) });
    await spendCollectionsQuota(bruno);
    expect((await expand(bruno, annasCollection, { size: 10, hint: null })).status).toBe(404);
    await resetCollectionsQuota(bruno);
  });
});

describe("AC-AMPLIAR-08: collections quota and global brake", () => {
  test("with the collections quota spent it answers 429 QUOTA_EXCEEDED and queues nothing", async () => {
    await spendCollectionsQuota(anna);
    const jobsBefore = await jobCount(anna);

    const res = await expand(anna, annasCollection, { size: 10, hint: null });
    expect(res.status).toBe(429);
    expect(res.body.code).toBe("QUOTA_EXCEEDED");
    expect(await jobCount(anna)).toBe(jobsBefore);
    expect(await collectionsUsed(anna)).toBe(DAILY_QUOTAS.collections);
    await resetCollectionsQuota(anna);
  });

  test("with the global brake it answers 503 AI_UNAVAILABLE without spending or queuing", async () => {
    await db.insert(aiBrake).values({ id: 1, unavailableUntil: nextQuotaReset(NOW) });
    const jobsBefore = await jobCount(anna);
    const used = await collectionsUsed(anna);

    const res = await expand(anna, annasCollection, { size: 10, hint: null });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ message: "AI is resting until the daily quota resets", code: "AI_UNAVAILABLE" });
    expect(await jobCount(anna)).toBe(jobsBefore);
    expect(await collectionsUsed(anna)).toBe(used);
    expect(fakeGemini.calls).toHaveLength(0);
  });

  test("creating and expanding share the collections quota", async () => {
    await resetCollectionsQuota(bruno);
    const brunos = (await createCollection(bruno.user.id, "Wohnung", [])).id;
    // Leave one unit: creating spends it, then expanding is refused
    await db.insert(aiUsage).values({
      userId: bruno.user.id,
      day: quotaDay(NOW),
      function: "collections",
      count: DAILY_QUOTAS.collections - 1,
    });

    // Both jobs succeed (a failed one would give its unit back)
    fakeGemini.respondWith(collectionAnswer(medicalEntries()));
    const created = await apiRequest("/ai/collections", {
      method: "POST",
      headers: { ...bruno.headers, "content-type": "application/json" },
      body: JSON.stringify({ topic: "la casa", size: 10 }),
    });
    expect(created.status).toBe(202);
    await jobWorker.idle();
    expect((await expand(bruno, brunos, { size: 10, hint: null })).status).toBe(429);

    // And the other way round: expanding spends the last unit, then creating is refused
    await resetCollectionsQuota(bruno);
    await db.insert(aiUsage).values({
      userId: bruno.user.id,
      day: quotaDay(NOW),
      function: "collections",
      count: DAILY_QUOTAS.collections - 1,
    });
    fakeGemini.respondWith({ entries: [] }); // done with addedCount 0: the unit stays spent
    expect((await expand(bruno, brunos, { size: 10, hint: null })).status).toBe(202);
    await jobWorker.idle();
    const refused = await apiRequest("/ai/collections", {
      method: "POST",
      headers: { ...bruno.headers, "content-type": "application/json" },
      body: JSON.stringify({ topic: "la casa", size: 10 }),
    });
    expect(refused.status).toBe(429);
    await resetCollectionsQuota(bruno);
  });
});
