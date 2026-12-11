// The `expand` job (specs/colecciones-ia-ampliar.md AC-AMPLIAR-03 to 07 and 10),
// queued directly on a worker with hand-driven timers (POST
// /ai/collections/:id/expand comes later) and run with the fake Gemini.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { aiJobs, collectionItems, collections } from "../../src/db/_index";
import { aiQuota } from "../../src/ai/quota";
import { EXPAND_MAX_LEMMAS } from "../../src/ai/config";
import { jobHandlers } from "../../src/ai/jobs/registry";
import { aiJobsStore } from "../../src/ai/jobs/store";
import { JobWorker, jobWorker, type JobTimers } from "../../src/ai/jobs/worker";
import { EXPAND_SYSTEM_INSTRUCTION } from "../../src/ai/prompts/expand";
import { EXPAND_JOB_KIND, type ExpandJobPayload } from "../../src/services/ai-jobs.service";
import { validDrafts } from "../../src/services/ai-collection-jobs";
import { lexemesService } from "../../src/services/lexemes.service";
import { SENTENCES_JOB_KIND } from "../../src/services/sentences-job";
import { useFreshDatabase } from "../support/pglite-client";
import { createUser } from "../support/auth";
import { createCollection } from "../support/seed";
import { fakeGemini } from "../support/fake-gemini";
import { medicalEntries, nounEntry } from "../support/collection-ai";

const NOW = new Date("2026-12-12T09:00:00Z");

/** Timers that never fire: a retried job stays waiting (one attempt per test). */
const stillTimers: JobTimers = { set: () => 0, clear: () => {} };

let worker: JobWorker;

/** Calls of the expand job (added senses also queue sentence jobs that call the AI). */
const expandCalls = () => fakeGemini.callsWith(EXPAND_SYSTEM_INSTRUCTION);
const expandAnswer = (entries: ReturnType<typeof medicalEntries>) => ({ entries });

/** Saves entries like the job does and returns their sense ids, in order. */
async function saveEntries(entries: ReturnType<typeof medicalEntries>) {
  const saved = await lexemesService.saveMany(validDrafts(entries, await lexemesService.validationContext()));
  return saved.map((lexeme) => lexeme.senseIds[0]!);
}

/** Reserves the request's unit, queues the job, lets the worker run it and returns the stored job. */
async function runExpand(userId: string, payload: ExpandJobPayload) {
  await aiQuota.reserve(userId, "collections");
  const id = await worker.enqueue(EXPAND_JOB_KIND, payload, userId);
  await worker.idle();
  return (await aiJobsStore.get(id))!;
}

const lemmasIn = async (collectionId: string) =>
  (await db.select({ senseId: collectionItems.senseId }).from(collectionItems).where(eq(collectionItems.collectionId, collectionId))).length;
const collectionsUsed = async (userId: string) => (await aiQuota.summary(userId)).functions.collections.used;

beforeAll(async () => {
  await useFreshDatabase();
});

beforeEach(() => {
  clock.now = () => NOW;
  fakeGemini.reset();
  worker = new JobWorker(jobHandlers, stillTimers);
});

afterEach(async () => {
  await worker.idle();
  await jobWorker.idle();
  clock.reset();
  fakeGemini.reset();
});

afterAll(() => worker.stop());

describe("AC-AMPLIAR-03: the prompt knows the collection", () => {
  test("title, description, existing lemmas and the hint go in the prompt; 10 asks for 13 new entries", async () => {
    const { user: user } = await createUser("Ana");
    const senseIds = await saveEntries(medicalEntries().slice(0, 2));
    const collection = await createCollection(user.id, "En el médico", senseIds, "Palabras para la consulta");
    fakeGemini.respondWith(expandAnswer([]));

    await runExpand(user.id, { collectionId: collection.id, size: 10, hint: "más verbos" });
    expect(expandCalls()).toHaveLength(1);
    const prompt = String(expandCalls()[0]!.contents);
    expect(prompt).toContain("En el médico");
    expect(prompt).toContain("Palabras para la consulta");
    expect(prompt).toContain(JSON.stringify(["Schmerz", "Termin"]));
    expect(prompt).toContain("más verbos");
    expect(prompt).toContain("13 new entries");
    const system = String((expandCalls()[0]!.config as any).systemInstruction);
    expect(system).toContain("Never return a lemma of the existing list");
  });

  test("without a hint the prompt has no hint line", async () => {
    const { user: user } = await createUser("Berta");
    const collection = await createCollection(user.id, "Vacía");
    fakeGemini.respondWith(expandAnswer([]));

    await runExpand(user.id, { collectionId: collection.id, size: 20, hint: null });
    const prompt = String(expandCalls()[0]!.contents);
    expect(prompt).not.toContain("Hint:");
    expect(prompt).toContain("26 new entries");
  });
});

describe("AC-AMPLIAR-04: thirteen valid entries, three already in the collection", () => {
  test("adds the 10 new senses in the AI's order and ends done with addedCount 10 and the collection id", async () => {
    const { user: user } = await createUser("Carla");
    const entries = medicalEntries();
    const existing = await saveEntries([entries[1]!, entries[4]!, entries[7]!]);
    const collection = await createCollection(user.id, "Médico", existing);
    fakeGemini.respondWith(expandAnswer(entries));

    const job = await runExpand(user.id, { collectionId: collection.id, size: 10, hint: null });
    expect(job).toMatchObject({ status: "done", result: { collectionId: collection.id, addedCount: 10 } });
    expect(await lemmasIn(collection.id)).toBe(13);
    // Global senses reused: no second sense for the lemmas that were already there
    const again = await saveEntries([entries[1]!]);
    expect(again[0]).toBe(existing[0]!);
    // The unit reserved by the request stays spent
    expect(await collectionsUsed(user.id)).toBe(1);
  });

  test("invalid entries are dropped without a retry and only `size` senses are added", async () => {
    const { user: user } = await createUser("Dora");
    const collection = await createCollection(user.id, "Médico");
    // Lowercase nouns fail validation; 13 valid + 2 broken still leave 10 added
    fakeGemini.respondWith(expandAnswer([nounEntry("fieber", "fiebre"), ...medicalEntries(), nounEntry("praxis", "consulta")]));

    const job = await runExpand(user.id, { collectionId: collection.id, size: 10, hint: null });
    expect(job).toMatchObject({ status: "done", result: { addedCount: 10 } });
    expect(expandCalls()).toHaveLength(1);
  });
});

describe("AC-AMPLIAR-05: nothing new", () => {
  test("entries already in this or another own collection end done with addedCount 0 and the collection unchanged", async () => {
    const { user: user } = await createUser("Elena");
    const senseIds = await saveEntries(medicalEntries());
    const collection = await createCollection(user.id, "Médico", senseIds.slice(0, 5));
    await createCollection(user.id, "Otra", senseIds.slice(5));
    fakeGemini.respondWith(expandAnswer(medicalEntries()));

    const job = await runExpand(user.id, { collectionId: collection.id, size: 10, hint: null });
    expect(job).toMatchObject({ status: "done", result: { collectionId: collection.id, addedCount: 0 } });
    expect(await lemmasIn(collection.id)).toBe(5);
    // The AI was used: the unit is not given back
    expect(await collectionsUsed(user.id)).toBe(1);
  });

  test("no valid entry at all also ends done with addedCount 0", async () => {
    const { user: user } = await createUser("Fina");
    const collection = await createCollection(user.id, "Médico");
    fakeGemini.respondWith(expandAnswer([nounEntry("fieber", "fiebre")]));

    const job = await runExpand(user.id, { collectionId: collection.id, size: 10, hint: null });
    expect(job).toMatchObject({ status: "done", result: { addedCount: 0 } });
    expect(await collectionsUsed(user.id)).toBe(1);
  });
});

describe("AC-AMPLIAR-06: added senses queue their sentences", () => {
  test("a sentences job is queued for the senses added, as when adding them by hand", async () => {
    const { user: user } = await createUser("Gema");
    const collection = await createCollection(user.id, "Médico");
    fakeGemini.respondWith(expandAnswer(medicalEntries()));

    await runExpand(user.id, { collectionId: collection.id, size: 10, hint: null });
    const added = await db.select({ senseId: collectionItems.senseId }).from(collectionItems).where(eq(collectionItems.collectionId, collection.id));
    const jobs = await db.select({ payload: aiJobs.payload }).from(aiJobs).where(eq(aiJobs.kind, SENTENCES_JOB_KIND));
    const queued = new Set(jobs.flatMap((job) => (job.payload as { senseIds: string[] }).senseIds));
    expect(added).toHaveLength(10);
    for (const { senseId } of added) expect(queued.has(senseId)).toBe(true);
  });
});

describe("AC-AMPLIAR-07: the job is idempotent", () => {
  test("running it again after the senses were added (service asleep before done) adds no second batch", async () => {
    const { user: user } = await createUser("Inés");
    const collection = await createCollection(user.id, "Médico");
    const handler = jobHandlers.get(EXPAND_JOB_KIND)!;
    const payload: ExpandJobPayload = { collectionId: collection.id, size: 10, hint: null };
    const id = await aiJobsStore.insert({ kind: EXPAND_JOB_KIND, payload, userId: user.id, now: NOW });
    // Claimed by a run that never finished: the workers leave it alone
    await db.update(aiJobs).set({ status: "running", attempts: 1, lockedUntil: new Date(NOW.getTime() + 3600_000) }).where(eq(aiJobs.id, id));
    fakeGemini.respondWith(expandAnswer([...medicalEntries(), nounEntry("Fieber", "fiebre", "Fieber")]));

    const first = await handler({ id, userId: user.id, payload, attempt: 1 });
    const second = await handler({ id, userId: user.id, payload, attempt: 2 });
    expect(first).toEqual({ collectionId: collection.id, addedCount: 10 });
    expect(second).toEqual(first);
    expect(await lemmasIn(collection.id)).toBe(10);
    expect(expandCalls()).toHaveLength(1);
  });
});

describe("a deleted collection", () => {
  test("ends failed with AI_FAILED without calling the AI and gives the unit back", async () => {
    const { user: user } = await createUser("Juan");
    const collection = await createCollection(user.id, "Borrada");
    await db.delete(collections).where(eq(collections.id, collection.id));

    const job = await runExpand(user.id, { collectionId: collection.id, size: 10, hint: null });
    expect(job).toMatchObject({ status: "failed", error: "AI_FAILED" });
    expect(expandCalls()).toHaveLength(0);
    expect(await collectionsUsed(user.id)).toBe(0);
  });

  test("someone else's collection is treated the same", async () => {
    const { user: owner } = await createUser("Karl");
    const { user: other } = await createUser("Lola");
    const collection = await createCollection(owner.id, "De Karl");

    const job = await runExpand(other.id, { collectionId: collection.id, size: 10, hint: null });
    expect(job).toMatchObject({ status: "failed", error: "AI_FAILED" });
    expect(expandCalls()).toHaveLength(0);
  });

  test("an answer that never fits the schema ends failed with AI_FAILED after one retry, unit given back", async () => {
    const { user: user } = await createUser("Marta");
    const collection = await createCollection(user.id, "Médico");
    // No `entries`: the answer never fits the output schema
    fakeGemini.respondWith({ title: "Médico" });

    const job = await runExpand(user.id, { collectionId: collection.id, size: 10, hint: null });
    expect(job).toMatchObject({ status: "failed", error: "AI_FAILED" });
    expect(expandCalls()).toHaveLength(2);
    expect(await collectionsUsed(user.id)).toBe(0);
    expect(await lemmasIn(collection.id)).toBe(0);
  });
});

describe("AC-AMPLIAR-10: at most the 500 most recent lemmas", () => {
  test("a collection of 600 lemmas sends only the 500 added last, newest first", async () => {
    const { user: user } = await createUser("Nora");
    const letters = "abcdefghijklmnopqrstuvwxyz";
    const lemmas = Array.from({ length: 600 }, (_, i) => `Ding${letters[Math.floor(i / 26) % 26]}${letters[i % 26]}`);
    const senseIds = await saveEntries(lemmas.map((lemma) => nounEntry(lemma, "cosa")));
    expect(senseIds).toHaveLength(600);
    const collection = await createCollection(user.id, "Cosas", senseIds);
    fakeGemini.respondWith(expandAnswer([]));

    await runExpand(user.id, { collectionId: collection.id, size: 10, hint: null });
    const prompt = String(expandCalls()[0]!.contents);
    const sent = JSON.parse(prompt.match(/Existing lemmas \(do not repeat them\): (\[.*\])/)![1]!) as string[];
    expect(sent).toHaveLength(EXPAND_MAX_LEMMAS);
    expect(sent).toEqual(lemmas.slice(100).reverse());
  });
});
