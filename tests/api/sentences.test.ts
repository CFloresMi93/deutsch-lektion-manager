// GET /sentences, rotation and cleanup of the sentence bank (specs/frases.md
// AC-FRASES-02, 04, 06 and 07). Sentences are generated through the app's
// worker and the fake Gemini (tests/support/sentence-ai.ts).
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { aiJobs, sentenceSenses, sentences } from "../../src/db/_index";
import { DB_LIMIT_BYTES, SENTENCE_ROTATE_AFTER } from "../../src/ai/config";
import { jobWorker } from "../../src/ai/jobs/worker";
import { maintenance } from "../../src/ai/maintenance";
import { databaseStorage } from "../../src/ai/storage";
import { toSentenceDraft } from "../../src/ai/schemas/sentences";
import { validateSentence } from "../../src/ai/validate/sentence";
import { db } from "../../src/lib/client";
import { sentenceBank } from "../../src/services/sentence-bank";
import { SENTENCE_ROTATION_JOB_KIND, SENTENCES_JOB_KIND } from "../../src/services/sentences-job";
import { apiRequest } from "../support/contract-request";
import { createUserWithApiKey } from "../support/auth";
import { fakeGemini, type GenerateContentParams } from "../support/fake-gemini";
import { useFreshDatabase } from "../support/pglite-client";
import { createCollection, seedLexemes } from "../support/seed";
import { requestedSenses, sentenceCalls, sentencesAnswer, validSentence } from "../support/sentence-ai";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;
type SentencesBody = {
  message: string;
  data: { sentences: { id: string; senseIds: string[]; de: string }[]; preparing: string[] };
};

let user: User;
let seeded: Awaited<ReturnType<typeof seedLexemes>>;
const sense = (key: string) => seeded.senseIds.get(key)!;

/** Creates a collection and adds the senses through the API (runs the sentence jobs). */
async function collectionWith(senseIds: string[]): Promise<string> {
  const collection = await createCollection(user.user.id, `C${Math.random()}`);
  const res = await apiRequest(`/collections/${collection.id}/items`, {
    method: "POST",
    headers: { ...user.headers, "content-type": "application/json" },
    body: JSON.stringify({ senseIds }),
  });
  expect(res.status).toBe(200);
  await jobWorker.idle();
  return collection.id;
}

async function getSentences(collectionIds: string[]): Promise<SentencesBody> {
  const res = await apiRequest(`/sentences?collectionIds=${collectionIds.join(",")}`, { headers: user.headers });
  expect(res.status).toBe(200);
  return (await res.json()) as SentencesBody;
}

async function sentenceIdsOf(senseId: string): Promise<string[]> {
  const rows = await db.select({ id: sentenceSenses.sentenceId }).from(sentenceSenses).where(eq(sentenceSenses.senseId, senseId));
  return rows.map((row) => row.id).sort();
}

const servedCounts = async (ids: string[]) =>
  new Map(
    (await db.select({ id: sentences.id, n: sentences.servedCount }).from(sentences).where(inArray(sentences.id, ids))).map(
      (row) => [row.id, row.n],
    ),
  );

/** Saves one extra valid sentence for `senseKey` that also uses `extraKeys`. */
async function insertSentence(senseKey: string, pos: "noun" | "verb", i: number, extraKeys: string[] = []) {
  const lemma = senseKey.split(".")[0]!;
  const prompt = { senseId: sense(senseKey), lemma, pos, translations: [], note: null, reflexive: "none" as const, preposition: null, grammar: null, count: 1 };
  const draft = toSentenceDraft(validSentence(prompt, i, extraKeys.map(sense)));
  const result = validateSentence(draft, { senseId: sense(senseKey), pos, lemma, forms: [] });
  if (!result.ok) throw new Error(result.errors.join("; "));
  return await sentenceBank.insert(result.sentence);
}

/** Keeps queued jobs waiting until `release()` runs them (no race with the worker). */
function holdWorker() {
  const wake = spyOn(jobWorker, "wake").mockResolvedValue(undefined);
  return async () => {
    wake.mockRestore();
    await jobWorker.wake();
    await jobWorker.idle();
  };
}

beforeEach(async () => {
  await useFreshDatabase();
  user = await createUserWithApiKey();
  seeded = await seedLexemes();
  fakeGemini.reset();
  fakeGemini.respondWith(sentencesAnswer);
});

afterEach(() => {
  (databaseStorage.size as any).mockRestore?.();
  fakeGemini.reset();
});

describe("AC-FRASES-04: GET /sentences", () => {
  test("returns every sentence of the collections' senses once, in the example's shape, and counts each use", async () => {
    const first = await collectionWith([sense("Bus"), sense("warten")]);
    const second = await collectionWith([sense("Bus"), sense("Zug")]);
    // A sentence shared by Zug and Bus (both collections reach it)
    const shared = await insertSentence("Zug", "noun", 3, ["Bus"]);
    fakeGemini.reset();

    // apiRequest checks the contract and the keys of specs/ejemplos-api/sentences.json
    const body = await getSentences([first, second]);
    expect(body.message).toBe("Sentences");
    const ids = body.data.sentences.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual(
      [...new Set([...(await sentenceIdsOf(sense("Bus"))), ...(await sentenceIdsOf(sense("warten"))), ...(await sentenceIdsOf(sense("Zug")))])].sort(),
    );
    expect(ids).toHaveLength(10);
    expect(body.data.sentences.find((s) => s.id === shared)!.senseIds.sort()).toEqual([sense("Bus"), sense("Zug")].sort());
    expect(body.data.preparing).toEqual([]);

    expect([...(await servedCounts(ids)).values()].every((n) => n === 1)).toBe(true);
    await getSentences([second]);
    const counts = await servedCounts(ids);
    expect(counts.get(shared)).toBe(2);
    for (const id of await sentenceIdsOf(sense("warten"))) expect(counts.get(id)).toBe(1);

    // Reading never calls the AI
    expect(fakeGemini.calls).toHaveLength(0);
  });

  test("unknown collections give nothing; another user's collection can be read", async () => {
    const mine = await collectionWith([sense("Bus")]);
    const other = await createUserWithApiKey();
    const res = await apiRequest(`/sentences?collectionIds=${mine}`, { headers: other.headers });
    expect(((await res.json()) as SentencesBody).data.sentences).toHaveLength(3);

    const unknown = await getSentences([crypto.randomUUID()]);
    expect(unknown.data).toEqual({ sentences: [], preparing: [] });
  });

  test("validation: 1-20 UUIDs and an API key", async () => {
    const tooMany = Array.from({ length: 21 }, () => crypto.randomUUID()).join(",");
    for (const query of ["", "?collectionIds=", "?collectionIds=nope", `?collectionIds=${tooMany}`]) {
      const res = await apiRequest(`/sentences${query}`, { headers: user.headers });
      expect(res.status).toBe(400);
    }
    const res = await apiRequest(`/sentences?collectionIds=${crypto.randomUUID()}`);
    expect(res.status).toBe(401);
  });
});

describe("AC-FRASES-02: discarded sentences leave the sense preparing and it is queued again", () => {
  test("a template that does not fill to de, or a verb without its slot, is discarded", async () => {
    fakeGemini.respondWith((params: GenerateContentParams) => ({
      sentences: requestedSenses(params).flatMap((s) =>
        Array.from({ length: s.count }, (_, i) => {
          const sentence = validSentence(s, i);
          // warten: the verb as plain text, without its V slot
          if (s.pos === "verb") return { ...sentence, template: sentence.de, slots: [] };
          // Bus: the first sentence no longer fills to de
          return i === 0 ? { ...sentence, template: `${sentence.template} Falsch` } : sentence;
        }),
      ),
    }));
    const collection = await collectionWith([sense("warten"), sense("Bus")]);
    expect(await sentenceIdsOf(sense("warten"))).toHaveLength(0);
    expect(await sentenceIdsOf(sense("Bus"))).toHaveLength(2);

    fakeGemini.reset();
    fakeGemini.respondWith(sentencesAnswer);
    const release = holdWorker();
    const body = await getSentences([collection]);
    expect(body.data.preparing).toEqual([sense("warten"), sense("Bus")]);
    expect(body.data.sentences).toHaveLength(2);
    // GET itself does not call the AI: it queues a job
    expect(fakeGemini.calls).toHaveLength(0);
    const queued = await db.select().from(aiJobs).where(and(eq(aiJobs.kind, SENTENCES_JOB_KIND), eq(aiJobs.status, "queued")));
    expect(queued.map((job) => job.payload)).toEqual([{ senseIds: [sense("warten"), sense("Bus")] }]);

    // A second read while the job is pending queues nothing more
    await getSentences([collection]);
    expect(await db.$count(aiJobs, and(eq(aiJobs.kind, SENTENCES_JOB_KIND), eq(aiJobs.status, "queued")))).toBe(1);

    await release();
    expect(requestedSenses(sentenceCalls()[0]!).map((s) => [s.senseId, s.count])).toEqual([
      [sense("warten"), 3],
      [sense("Bus"), 1],
    ]);
    expect((await getSentences([collection])).data.preparing).toEqual([]);
    expect(await sentenceIdsOf(sense("warten"))).toHaveLength(3);
    expect(await sentenceIdsOf(sense("Bus"))).toHaveLength(3);
  });
});

describe("AC-FRASES-06: rotation without growth", () => {
  async function wornBusSentence() {
    const collection = await collectionWith([sense("Bus")]);
    const [worn, ...others] = await sentenceIdsOf(sense("Bus"));
    await db.update(sentences).set({ servedCount: SENTENCE_ROTATE_AFTER }).where(eq(sentences.id, worn!));
    fakeGemini.reset();
    return { collection, worn: worn!, others };
  }

  test("a sentence served more than 200 times is replaced by a new one of the same sense", async () => {
    fakeGemini.respondWith(sentencesAnswer);
    const { collection, worn, others } = await wornBusSentence();
    fakeGemini.respondWith(sentencesAnswer);
    const release = holdWorker();

    await getSentences([collection]); // 200 -> 201: rotation queued
    const [job] = await db.select().from(aiJobs).where(eq(aiJobs.kind, SENTENCE_ROTATION_JOB_KIND));
    expect(job!.payload).toEqual({ sentenceIds: [worn] });
    // Still served while it waits; no second job for it
    await getSentences([collection]);
    expect(await db.$count(aiJobs, eq(aiJobs.kind, SENTENCE_ROTATION_JOB_KIND))).toBe(1);

    await release();
    expect(requestedSenses(sentenceCalls()[0]!).map((s) => [s.senseId, s.count])).toEqual([[sense("Bus"), 1]]);
    const now = await sentenceIdsOf(sense("Bus"));
    expect(now).toHaveLength(3);
    expect(now).not.toContain(worn);
    for (const id of others) expect(now).toContain(id);
    const [fresh] = now.filter((id) => !others.includes(id));
    expect((await servedCounts([fresh!])).get(fresh!)).toBe(0);
  });

  test("if the new sentence does not pass the validation the old one stays", async () => {
    fakeGemini.respondWith(sentencesAnswer);
    const { collection, worn } = await wornBusSentence();
    fakeGemini.respondWith((params: GenerateContentParams) => {
      const answer = sentencesAnswer(params);
      for (const sentence of answer.sentences) sentence.template = `${sentence.template} Falsch`;
      return answer;
    });

    await getSentences([collection]);
    await jobWorker.idle();
    expect(sentenceCalls()).toHaveLength(1);
    const now = await sentenceIdsOf(sense("Bus"));
    expect(now).toHaveLength(3);
    expect(now).toContain(worn);
    expect((await servedCounts([worn])).get(worn)).toBe(SENTENCE_ROTATE_AFTER + 1);
  });

  test("replacements still happen with the database near its limit", async () => {
    fakeGemini.respondWith(sentencesAnswer);
    const { collection, worn } = await wornBusSentence();
    fakeGemini.respondWith(sentencesAnswer);
    spyOn(databaseStorage, "size").mockResolvedValue({ sizeBytes: 0.71 * DB_LIMIT_BYTES, limitBytes: DB_LIMIT_BYTES, usage: 0.71 });

    await getSentences([collection]);
    await jobWorker.idle();
    const now = await sentenceIdsOf(sense("Bus"));
    expect(now).toHaveLength(3);
    expect(now).not.toContain(worn);
  });
});

describe("AC-FRASES-07: maintenance removes sentences no collection uses", () => {
  test("a sense removed from every collection loses its sentences; senses still in one keep theirs", async () => {
    const first = await collectionWith([sense("Bus"), sense("Zug")]);
    const second = await collectionWith([sense("Bus")]);
    const shared = await insertSentence("Haus", "noun", 3, ["Zug"]); // Haus is in no collection, Zug is
    const busSentences = await sentenceIdsOf(sense("Bus"));
    const zugSentences = await sentenceIdsOf(sense("Zug"));

    for (const collection of [first, second]) {
      const res = await apiRequest(`/collections/${collection}/items/${sense("Bus")}`, { method: "DELETE", headers: user.headers });
      expect(res.status).toBe(200);
    }
    const summary = await maintenance.run();
    expect(summary.orphanSentences).toBe(3);
    expect(await sentenceIdsOf(sense("Bus"))).toEqual([]);
    expect(await sentenceIdsOf(sense("Zug"))).toEqual(zugSentences);
    expect(zugSentences).toContain(shared);
    expect(await db.$count(sentences, inArray(sentences.id, busSentences))).toBe(0);
  });

  test("a sense still in one collection keeps its sentences", async () => {
    const first = await collectionWith([sense("Bus")]);
    await collectionWith([sense("Bus")]);
    const res = await apiRequest(`/collections/${first}/items/${sense("Bus")}`, { method: "DELETE", headers: user.headers });
    expect(res.status).toBe(200);

    const summary = await maintenance.run();
    expect(summary.orphanSentences).toBe(0);
    expect(await sentenceIdsOf(sense("Bus"))).toHaveLength(3);
  });
});
