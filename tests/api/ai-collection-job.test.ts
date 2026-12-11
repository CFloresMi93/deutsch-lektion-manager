// The `collection` job (AC-COLIA-02 to 06 and 09): POST /ai/collections, the
// shared worker runs the job with the fake Gemini, GET /ai/jobs/:id reports it.
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { aiJobs, collections, lexemes } from "../../src/db/_index";
import { aiQuota } from "../../src/ai/quota";
import { jobHandlers } from "../../src/ai/jobs/registry";
import { aiJobsStore } from "../../src/ai/jobs/store";
import { jobWorker } from "../../src/ai/jobs/worker";
import { COLLECTION_SYSTEM_INSTRUCTION, collectionEntryCount } from "../../src/ai/prompts/collection";
import { COLLECTION_JOB_KIND } from "../../src/services/ai-jobs.service";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedLexemes } from "../support/seed";
import { fakeGemini } from "../support/fake-gemini";
import { collectionAnswer, medicalEntries, nounEntry, verbEntry } from "../support/collection-ai";

/** Calls of the collection job (added senses also queue sentence jobs that call the AI). */
const collectionCalls = () => fakeGemini.callsWith(COLLECTION_SYSTEM_INSTRUCTION);

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

const NOW = new Date("2026-12-08T09:00:00Z");

let seeded: Awaited<ReturnType<typeof seedLexemes>>;

async function call(user: User, method: string, path: string, body?: unknown) {
  const res = await apiRequest(path, {
    method,
    headers: { ...user.headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

/** Requests a collection, lets the worker run the job and returns the AiJob. */
async function runCollection(user: User, body: unknown) {
  const accepted = await call(user, "POST", "/ai/collections", body);
  expect(accepted.status).toBe(202);
  await jobWorker.idle();
  const job = await call(user, "GET", `/ai/jobs/${accepted.body.data.jobId}`);
  expect(job.status).toBe(200);
  return job.body.data;
}

const getCollection = (user: User, id: string) => call(user, "GET", `/collections/${id}`);
const lemmasOf = (items: any[]) => items.map((item) => item.lexeme.lemma);
const collectionCount = async (user: User) =>
  (await db.select({ id: collections.id }).from(collections).where(eq(collections.userId, user.user.id))).length;
const collectionsUsed = async (user: User) => (await aiQuota.summary(user.user.id)).functions.collections.used;

beforeAll(async () => {
  await useFreshDatabase();
  seeded = await seedLexemes();
});

beforeEach(() => {
  clock.now = () => NOW;
  fakeGemini.reset();
});

afterEach(async () => {
  await jobWorker.idle();
  clock.reset();
  fakeGemini.reset();
});

test("a collection of 10, 20 or 30 asks for 13, 26 or 39 entries (size × 1.3 rounded up)", () => {
  expect([10, 20, 30].map(collectionEntryCount)).toEqual([13, 26, 39]);
});

describe("AC-COLIA-02: thirteen valid entries make a collection of 10", () => {
  test("the job ends done and GET /ai/jobs/:id gives the collection with the AI's title and description", async () => {
    const user = await createUserWithApiKey("Ana");
    fakeGemini.respondWith(collectionAnswer(medicalEntries()));

    // apiRequest compares every key with specs/ejemplos-api/ai-job-done.json
    const job = await runCollection(user, { topic: "ir al médico", size: 10 });
    expect(job).toMatchObject({ kind: "collection", status: "done", addedCount: 10, error: null });
    expect(job.collectionId).toBeString();
    expect(collectionCalls()).toHaveLength(1);
    expect(String(collectionCalls()[0]!.contents)).toContain("ir al médico");
    expect(String(collectionCalls()[0]!.contents)).toContain("13 entries");

    const res = await getCollection(user, job.collectionId);
    expect(res.status).toBe(200);
    expect(res.body.data.collection).toMatchObject({ name: "Ir al médico", description: "Palabras para la consulta", owner: true, wordCount: 10 });
    // The first 10 in the AI's order, one sense each
    expect(lemmasOf(res.body.data.items)).toEqual(medicalEntries().slice(0, 10).map((entry) => entry.lemma));
    // The unit reserved by the request stays spent
    expect(await collectionsUsed(user)).toBe(1);
  });
});

describe("AC-COLIA-03: invalid entries are dropped without retrying", () => {
  test("4 broken entries of 13 leave a collection of 9 after a single AI call", async () => {
    const user = await createUserWithApiKey("Berta");
    const entries = medicalEntries().slice(0, 9);
    // Lowercase nouns fail validation (a noun starts with a capital letter)
    const broken = ["fieber", "tablette", "praxis", "spritze"].map((lemma) => nounEntry(lemma, "algo"));
    fakeGemini.respondWith(collectionAnswer([broken[0]!, ...entries.slice(0, 4), broken[1]!, broken[2]!, ...entries.slice(4), broken[3]!]));

    const job = await runCollection(user, { topic: "ir al médico", size: 10 });
    expect(job).toMatchObject({ status: "done", addedCount: 9 });
    expect(collectionCalls()).toHaveLength(1);

    const res = await getCollection(user, job.collectionId);
    expect(lemmasOf(res.body.data.items)).toEqual(entries.map((entry) => entry.lemma));
    const stored = await db.select({ id: lexemes.id }).from(lexemes).where(inArray(lexemes.lemma, ["fieber", "tablette", "praxis", "spritze"]));
    expect(stored).toHaveLength(0);
  });

  test("no valid entry ends the job failed with NO_VALID_WORDS, no collection and the unit given back", async () => {
    const user = await createUserWithApiKey("Carla");
    fakeGemini.respondWith(collectionAnswer([nounEntry("fieber", "fiebre"), nounEntry("tablette", "pastilla")]));

    const job = await runCollection(user, { topic: "ir al médico", size: 10 });
    expect(job).toMatchObject({ status: "failed", error: "NO_VALID_WORDS", collectionId: null, addedCount: null });
    expect(collectionCalls()).toHaveLength(1);
    expect(await collectionCount(user)).toBe(0);
    expect(await collectionsUsed(user)).toBe(0);
  });

  test("an answer that never fits the schema ends the job failed with AI_FAILED after one retry", async () => {
    const user = await createUserWithApiKey("Dora");
    // The default fake answer has no title or description
    const job = await runCollection(user, { topic: "ir al médico", size: 10 });
    expect(job).toMatchObject({ status: "failed", error: "AI_FAILED", collectionId: null });
    expect(collectionCalls()).toHaveLength(2);
    expect(await collectionCount(user)).toBe(0);
    expect(await collectionsUsed(user)).toBe(0);
  });
});

describe("AC-COLIA-04: senses the user already has are left out", () => {
  test("senses in another own collection are not repeated; the next ones fill the size", async () => {
    const user = await createUserWithApiKey("Elena");
    fakeGemini.respondWith(collectionAnswer(medicalEntries()));
    const first = await runCollection(user, { topic: "ir al médico", size: 10 });
    const firstItems = (await getCollection(user, first.collectionId)).body.data.items;
    // Keep only Termin and Schmerz in an own collection
    await db.delete(collections).where(eq(collections.id, first.collectionId));
    await createCollection(user.user.id, "Mía", firstItems.slice(0, 2).map((item: any) => item.sense.id));

    fakeGemini.reset();
    fakeGemini.respondWith(collectionAnswer(medicalEntries()));
    const second = await runCollection(user, { topic: "ir al médico", size: 10 });
    const items = (await getCollection(user, second.collectionId)).body.data.items;
    expect(lemmasOf(items)).toEqual(medicalEntries().slice(2, 12).map((entry) => entry.lemma));
  });

  test("someone else's collections do not count", async () => {
    const owner = await createUserWithApiKey("Fina");
    const other = await createUserWithApiKey("Gema");
    await createCollection(other.user.id, "De Gema", [seeded.senseIds.get("Arzt")!]);
    fakeGemini.respondWith(collectionAnswer([nounEntry("Arzt", "médico", "Ärzte"), ...medicalEntries()]));

    const job = await runCollection(owner, { topic: "ir al médico", size: 10 });
    const items = (await getCollection(owner, job.collectionId)).body.data.items;
    expect(lemmasOf(items)[0]).toBe("Arzt");
  });
});

describe("AC-COLIA-05: existing lexemes are reused", () => {
  test("an entry for a stored lexeme keeps its id and sense and creates no duplicate", async () => {
    const user = await createUserWithApiKey("Hugo");
    const arzt = nounEntry("Arzt", "médico", "Ärzte");
    arzt.noun!.genitiveSingular = "Arztes";
    fakeGemini.respondWith(collectionAnswer([arzt, ...medicalEntries()]));

    const job = await runCollection(user, { topic: "ir al médico", size: 10 });
    const [first] = (await getCollection(user, job.collectionId)).body.data.items;
    expect(first.lexeme.id).toBe(seeded.lexemeIds.get("Arzt")!);
    expect(first.sense.id).toBe(seeded.senseIds.get("Arzt")!);
    const stored = await db.select({ id: lexemes.id }).from(lexemes).where(eq(lexemes.lemma, "Arzt"));
    expect(stored).toHaveLength(1);
  });
});

describe("AC-COLIA-06: the job is idempotent", () => {
  test("running it again after the collection was created (service asleep before done) creates no second one", async () => {
    const user = await createUserWithApiKey("Inés");
    const handler = jobHandlers.get(COLLECTION_JOB_KIND)!;
    const payload = { topic: "ir al médico", text: null, size: 10 };
    const id = await aiJobsStore.insert({ kind: COLLECTION_JOB_KIND, payload, userId: user.user.id, now: NOW });
    // Claimed by a run that never finished: the shared worker leaves it alone
    await db.update(aiJobs).set({ status: "running", attempts: 1, lockedUntil: new Date(NOW.getTime() + 3600_000) }).where(eq(aiJobs.id, id));
    fakeGemini.respondWith(collectionAnswer(medicalEntries()));

    const first = await handler({ id, userId: user.user.id, payload, attempt: 1 });
    const second = await handler({ id, userId: user.user.id, payload, attempt: 2 });
    expect(first).toMatchObject({ addedCount: 10 });
    expect(second).toEqual(first);
    expect(await collectionCount(user)).toBe(1);
    expect(collectionCalls()).toHaveLength(1);
  });

  test("the worker retaking a job whose lock expired ends it done with the same collection", async () => {
    const user = await createUserWithApiKey("Juan");
    fakeGemini.respondWith(collectionAnswer(medicalEntries()));
    const job = await runCollection(user, { topic: "ir al médico", size: 10 });
    // Simulate the service sleeping between creating the collection and marking the job done
    await db.update(aiJobs).set({ status: "running", lockedUntil: new Date(NOW.getTime() - 1000) }).where(eq(aiJobs.id, job.id));

    await jobWorker.wake();
    const again = (await call(user, "GET", `/ai/jobs/${job.id}`)).body.data;
    expect(again).toMatchObject({ status: "done", collectionId: job.collectionId, addedCount: job.addedCount });
    expect(await collectionCount(user)).toBe(1);
    expect(collectionCalls()).toHaveLength(1);
  });
});

describe("AC-COLIA-09: a German text gives lemmas", () => {
  const TEXT =
    "Gestern ging ich mit meiner Schwester in die Stadt. Wir wollten neue Schuhe kaufen, aber die Geschäfte waren voll. " +
    "Deshalb gingen wir zuerst in ein kleines Café am Markt und tranken einen Kaffee. Danach fanden wir endlich einen Laden " +
    "mit schönen Schuhen. Meine Schwester kaufte rote Stiefel, und ich nahm ein Paar bequeme Turnschuhe. Am Abend fuhren wir " +
    "mit dem Bus nach Hause, müde, aber zufrieden mit unserem Tag in der Stadt. " +
    "Nächste Woche wollen wir wieder zusammen einkaufen gehen.";

  test("the prompt carries the text and asks for lemmas; «gehen» is saved, not «ging»", async () => {
    expect(TEXT.split(/\s+/)).toHaveLength(80);
    const user = await createUserWithApiKey("Karl");
    const gehen = verbEntry("gehen", "ir", {
      present2sg: "gehst",
      present3sg: "geht",
      preterite3sg: "ging",
      participle: "gegangen",
      auxiliary: "sein",
      separablePrefix: null,
      verbClass: "strong",
    });
    fakeGemini.respondWith(collectionAnswer([gehen, ...medicalEntries().slice(0, 9)], "Un día en la ciudad", "Vocabulario del texto"));

    const job = await runCollection(user, { text: TEXT, size: 10 });
    expect(job.status).toBe("done");
    const prompt = String(collectionCalls()[0]!.contents);
    expect(prompt).toContain(TEXT);
    expect(prompt).toContain("lemmas");
    const system = String((collectionCalls()[0]!.config as any).systemInstruction);
    expect(system).toContain("never inflected forms");

    const items = (await getCollection(user, job.collectionId)).body.data.items;
    expect(lemmasOf(items)[0]).toBe("gehen");
    const ging = await db.select({ id: lexemes.id }).from(lexemes).where(eq(lexemes.lemma, "ging"));
    expect(ging).toHaveLength(0);
  });
});
