// POST /ai/collections and GET /ai/jobs/:id (AC-COLIA-01, 07, 08)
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
import { fakeGemini } from "../support/fake-gemini";
import { collectionAnswer, medicalEntries } from "../support/collection-ai";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

let anna: User;
let bruno: User;

const NOW = new Date("2026-12-08T09:00:00Z");
const GERMAN_TEXT = "Gestern bin ich mit meiner Schwester in die Stadt gegangen.";

async function call(user: User, method: string, path: string, body?: unknown) {
  const res = await apiRequest(path, {
    method,
    headers: { ...user.headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

const requestCollection = (user: User, body: unknown) => call(user, "POST", "/ai/collections", body);
const getJob = (user: User, id: string) => call(user, "GET", `/ai/jobs/${id}`);
const collectionsUsed = async (user: User) => (await aiQuota.summary(user.user.id)).functions.collections.used;
const jobCount = async (user: User) =>
  (await db.select({ id: aiJobs.id }).from(aiJobs).where(eq(aiJobs.userId, user.user.id))).length;

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
  bruno = await createUserWithApiKey("Bruno");
});

beforeEach(() => {
  clock.now = () => NOW;
  fakeGemini.reset();
  // Queued jobs run in the shared worker: a valid answer keeps the reserved unit spent
  fakeGemini.respondWith(collectionAnswer(medicalEntries()));
});

afterEach(async () => {
  // The shared worker is woken by every enqueue: let it finish before the next test
  await jobWorker.idle();
  clock.reset();
  fakeGemini.reset();
  await db.delete(aiBrake);
});

describe("AC-COLIA-01: POST /ai/collections validates and queues a job", () => {
  test("a topic and size 10 answer 202 with the jobId of a queued collection job (ai-collection-accepted.json)", async () => {
    const before = await collectionsUsed(anna);
    // apiRequest compares every key with specs/ejemplos-api/ai-collection-accepted.json
    const res = await requestCollection(anna, { topic: "ir al médico", text: null, size: 10 });
    expect(res.status).toBe(202);
    expect(res.body.message).toBe("Job queued");

    const job = await aiJobsStore.get(res.body.data.jobId);
    expect(job?.kind).toBe("collection");
    expect(job?.userId).toBe(anna.user.id);
    expect(job?.payload).toEqual({ topic: "ir al médico", text: null, size: 10 });
    expect(await collectionsUsed(anna)).toBe(before + 1);
  });

  test("a German text alone is accepted too (topic omitted)", async () => {
    const res = await requestCollection(anna, { text: GERMAN_TEXT, size: 20 });
    expect(res.status).toBe(202);
    expect((await aiJobsStore.get(res.body.data.jobId))?.payload).toEqual({ topic: null, text: GERMAN_TEXT, size: 20 });
  });

  test.each([
    ["neither topic nor text", { topic: null, text: null, size: 10 }],
    ["both topic and text", { topic: "ir al médico", text: GERMAN_TEXT, size: 10 }],
    ["size 15", { topic: "ir al médico", size: 15 }],
    ["no size", { topic: "ir al médico" }],
    ["a topic shorter than 3", { topic: "ab", size: 10 }],
    ["a text shorter than 20", { text: "Ich gehe.", size: 10 }],
  ])("%s answers 400 and queues nothing", async (_, body) => {
    const jobsBefore = await jobCount(bruno);
    const used = await collectionsUsed(bruno);
    const res = await requestCollection(bruno, body);
    expect(res.status).toBe(400);
    expect(await jobCount(bruno)).toBe(jobsBefore);
    expect(await collectionsUsed(bruno)).toBe(used);
  });
});

describe("AC-COLIA-07: collections quota and global brake", () => {
  test("with the collections quota spent it answers 429 QUOTA_EXCEEDED and queues nothing", async () => {
    await db
      .insert(aiUsage)
      .values({ userId: bruno.user.id, day: quotaDay(NOW), function: "collections", count: DAILY_QUOTAS.collections })
      .onConflictDoUpdate({
        target: [aiUsage.userId, aiUsage.day, aiUsage.function],
        set: { count: DAILY_QUOTAS.collections },
      });
    const jobsBefore = await jobCount(bruno);

    const res = await requestCollection(bruno, { topic: "ir al médico", size: 10 });
    expect(res.status).toBe(429);
    expect(res.body.code).toBe("QUOTA_EXCEEDED");
    expect(await jobCount(bruno)).toBe(jobsBefore);
    expect(await collectionsUsed(bruno)).toBe(DAILY_QUOTAS.collections);

    await db
      .delete(aiUsage)
      .where(and(eq(aiUsage.userId, bruno.user.id), eq(aiUsage.function, "collections")));
  });

  test("with the global brake it answers 503 AI_UNAVAILABLE without spending or queuing (error-ai-unavailable.json)", async () => {
    await db.insert(aiBrake).values({ id: 1, unavailableUntil: nextQuotaReset(NOW) });
    const jobsBefore = await jobCount(anna);
    const used = await collectionsUsed(anna);

    const res = await requestCollection(anna, { topic: "ir al médico", size: 10 });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ message: "AI is resting until the daily quota resets", code: "AI_UNAVAILABLE" });
    expect(await jobCount(anna)).toBe(jobsBefore);
    expect(await collectionsUsed(anna)).toBe(used);
    expect(fakeGemini.calls).toHaveLength(0);
  });
});

describe("AC-COLIA-08: GET /ai/jobs/:id", () => {
  async function insertJob(user: User, changes: Partial<typeof aiJobs.$inferInsert> = {}) {
    const id = await aiJobsStore.insert({
      kind: "collection",
      payload: { topic: "ir al médico", text: null, size: 10 },
      userId: user.user.id,
      now: NOW,
    });
    // Moved off `queued` so the shared worker never claims it
    await db.update(aiJobs).set({ status: "running", lockedUntil: nextQuotaReset(NOW), ...changes }).where(eq(aiJobs.id, id));
    return id;
  }

  test("the owner gets the AiJob of ai-job-running.json", async () => {
    const id = await insertJob(anna);
    // apiRequest compares every key with specs/ejemplos-api/ai-job-running.json
    const res = await getJob(anna, id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      message: "Job",
      data: { id, kind: "collection", status: "running", collectionId: null, addedCount: null, error: null, createdAt: NOW.toISOString() },
    });
  });

  test("another user's job answers 404 NOT_FOUND, like a missing one", async () => {
    const id = await insertJob(anna);
    const res = await getJob(bruno, id);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");

    const missing = await getJob(bruno, "019b0000-0000-7000-8000-000000000000");
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual(res.body);
  });

  test("AC-AMPLIAR-09: a done job reports its collectionId and addedCount", async () => {
    const collectionId = "019b0000-0000-7000-8000-0000000000aa";
    const id = await insertJob(anna, { status: "done", result: { collectionId, addedCount: 8 }, lockedUntil: null });
    // apiRequest compares every key with specs/ejemplos-api/ai-job-done.json
    const res = await getJob(anna, id);
    expect(res.body.data).toMatchObject({ status: "done", collectionId, addedCount: 8, error: null });
  });

  test("a done job stored before addedCount existed reports addedCount null", async () => {
    const collectionId = "019b0000-0000-7000-8000-0000000000ab";
    const id = await insertJob(anna, { status: "done", result: { collectionId }, lockedUntil: null });
    expect((await getJob(anna, id)).body.data).toMatchObject({ status: "done", collectionId, addedCount: null });
  });

  test("addedCount is null while the job is not done, even if a result is stored", async () => {
    const result = { collectionId: "019b0000-0000-7000-8000-0000000000ac", addedCount: 5 };
    const id = await insertJob(anna, { result });
    expect((await getJob(anna, id)).body.data).toMatchObject({ status: "running", addedCount: null });
  });

  test("a failed job keeps NO_VALID_WORDS and reports any other error as AI_FAILED", async () => {
    const noWords = await insertJob(anna, { status: "failed", error: "NO_VALID_WORDS", lockedUntil: null });
    expect((await getJob(anna, noWords)).body.data).toMatchObject({ status: "failed", error: "NO_VALID_WORDS" });

    const other = await insertJob(anna, { status: "failed", error: "fetch failed", lockedUntil: null });
    expect((await getJob(anna, other)).body.data).toMatchObject({ status: "failed", error: "AI_FAILED", collectionId: null, addedCount: null });
  });

  test("a malformed id answers 400", async () => {
    expect((await getJob(anna, "not-a-uuid")).status).toBe(400);
  });
});
