// The `sentences` job (specs/frases.md): generation when senses are added
// (AC-FRASES-01) and the ceilings per sense, in total and near the database
// limit (AC-FRASES-05). Uses the app's worker and the fake Gemini.
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { aiJobs, sentenceSenses, sentences } from "../../src/db/_index";
import { DB_LIMIT_BYTES, MAX_SENTENCES, SENTENCES_MAX } from "../../src/ai/config";
import { jobWorker } from "../../src/ai/jobs/worker";
import { toSentenceDraft } from "../../src/ai/schemas/sentences";
import { databaseStorage } from "../../src/ai/storage";
import { fillTemplate, validateSentence, type SentenceSlot } from "../../src/ai/validate/sentence";
import { db, runInTransaction } from "../../src/lib/client";
import { sentenceBank } from "../../src/services/sentence-bank";
import {
  enqueueSentences,
  SENTENCES_BATCH,
  SENTENCES_JOB_KIND,
  sentenceLimits,
} from "../../src/services/sentences-job";
import { apiRequest } from "../support/contract-request";
import { createUserWithApiKey } from "../support/auth";
import { fakeGemini } from "../support/fake-gemini";
import { useFreshDatabase } from "../support/pglite-client";
import { createCollection, seedLexemes } from "../support/seed";
import { requestedSenses, sentenceCalls, sentencesAnswer, validSentence } from "../support/sentence-ai";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

const TWELVE = ["Arzt", "Bank.banco", "Bank.entidad", "Leute", "Bus", "Zug", "Haus", "Milch", "warten", "anrufen", "krank", "heute"];

let user: User;
let seeded: Awaited<ReturnType<typeof seedLexemes>>;
const sense = (key: string) => seeded.senseIds.get(key)!;

async function addItems(senseIds: string[]) {
  const collection = await createCollection(user.user.id, "Frases");
  const res = await apiRequest(`/collections/${collection.id}/items`, {
    method: "POST",
    headers: { ...user.headers, "content-type": "application/json" },
    body: JSON.stringify({ senseIds }),
  });
  expect(res.status).toBe(200);
  await jobWorker.idle();
}

async function sentencesOf(senseId: string) {
  return await db
    .select({ sentence: sentences })
    .from(sentences)
    .innerJoin(sentenceSenses, eq(sentenceSenses.sentenceId, sentences.id))
    .where(eq(sentenceSenses.senseId, senseId));
}

const countOf = async (senseId: string) => (await sentenceBank.countBySense([senseId])).get(senseId)!;

beforeEach(async () => {
  await useFreshDatabase();
  user = await createUserWithApiKey();
  seeded = await seedLexemes();
  fakeGemini.reset();
  fakeGemini.respondWith(sentencesAnswer);
});

afterEach(() => {
  sentenceLimits.perSense = SENTENCES_MAX;
  sentenceLimits.total = MAX_SENTENCES;
  (databaseStorage.size as any).mockRestore?.();
  fakeGemini.reset();
});

describe("AC-FRASES-01: adding senses generates their sentences", () => {
  test("12 senses without sentences: 2 calls (10 + 2) and 3 valid sentences per sense", async () => {
    const ids = TWELVE.map(sense);
    await addItems(ids);

    const calls = sentenceCalls();
    expect(calls).toHaveLength(2);
    expect(requestedSenses(calls[0]!).map((s) => s.senseId)).toEqual(ids.slice(0, SENTENCES_BATCH));
    expect(requestedSenses(calls[1]!).map((s) => s.senseId)).toEqual(ids.slice(SENTENCES_BATCH));
    expect(requestedSenses(calls[0]!).every((s) => s.count === 3)).toBe(true);

    const jobs = await db.select().from(aiJobs).where(eq(aiJobs.kind, SENTENCES_JOB_KIND));
    expect(jobs).toHaveLength(2);
    expect(jobs.every((job) => job.status === "done")).toBe(true);

    for (const id of ids) {
      const rows = await sentencesOf(id);
      expect(rows).toHaveLength(3);
      for (const { sentence } of rows) {
        expect(fillTemplate(sentence.template, sentence.slots as SentenceSlot[])).toBe(sentence.de);
        expect(sentence.accepted[0]).toBe(sentence.de);
      }
    }
  });

  test("the prompt carries what each sense needs (lemma, pos, translations, preposition, grammar)", async () => {
    await addItems([sense("warten")]);
    const [listed] = requestedSenses(sentenceCalls()[0]!);
    expect(listed).toMatchObject({
      senseId: sense("warten"),
      lemma: "warten",
      pos: "verb",
      translations: ["esperar a"],
      preposition: { word: "auf", case: "accusative" },
      count: 3,
    });
    expect(listed!.grammar).toHaveProperty("participle");
  });

  test("senses that already have 3 sentences, or are already queued, are not queued again", async () => {
    await addItems([sense("Arzt")]);
    expect(await countOf(sense("Arzt"))).toBe(3);
    fakeGemini.reset();
    fakeGemini.respondWith(sentencesAnswer);

    await addItems([sense("Arzt")]);
    expect(sentenceCalls()).toHaveLength(0);

    // A job still pending for Bus: queuing Bus and Zug only queues Zug (rolled back: no job kept)
    await runInTransaction(async () => {
      await db.insert(aiJobs).values({ kind: SENTENCES_JOB_KIND, payload: { senseIds: [sense("Bus")] }, status: "queued" });
      expect(await enqueueSentences([sense("Bus"), sense("Zug"), sense("Arzt")])).toEqual([sense("Zug")]);
      throw new Error("rollback");
    }).catch(() => undefined);
    expect(await db.select().from(aiJobs).where(eq(aiJobs.status, "queued"))).toHaveLength(0);
  });

  test("invalid sentences are discarded without retry and the sense keeps what is missing", async () => {
    fakeGemini.respondWith((params) => {
      const answer = sentencesAnswer(params);
      // the first sentence's template no longer fills to de
      answer.sentences[0]!.template = `${answer.sentences[0]!.template} Falsch`;
      return answer;
    });
    await addItems([sense("Bus")]);
    expect(sentenceCalls()).toHaveLength(1);
    expect(await countOf(sense("Bus"))).toBe(2);
  });

  test("an answer that does not fit the schema twice fails the job and saves nothing", async () => {
    fakeGemini.respondWith({ nothing: true });
    await addItems([sense("Bus")]);
    expect(sentenceCalls()).toHaveLength(2);
    const [job] = await db.select().from(aiJobs).where(eq(aiJobs.kind, SENTENCES_JOB_KIND));
    expect(job).toMatchObject({ status: "failed", error: "AI_FAILED" });
    expect(await countOf(sense("Bus"))).toBe(0);
  });
});

describe("AC-FRASES-05: ceilings", () => {
  test("a sense never goes over 6 sentences, even through other senses' sentences", async () => {
    // Bus already has 2 sentences in the bank
    const busPrompt = { senseId: sense("Bus"), lemma: "Bus", pos: "noun" as const, translations: ["autobús"], note: null, reflexive: "none" as const, preposition: null, grammar: null, count: 2 };
    const busRequest = { senseId: sense("Bus"), pos: "noun" as const, lemma: "Bus", forms: [] };
    for (const i of [4, 5]) {
      const result = validateSentence(toSentenceDraft(validSentence(busPrompt, i)), busRequest);
      if (!result.ok) throw new Error(result.errors.join("; "));
      await sentenceBank.insert(result.sentence);
    }
    expect(await countOf(sense("Bus"))).toBe(2);

    // Zug's and Haus's sentences also use Bus: Bus gets its missing one, then 3 more, then nothing
    fakeGemini.respondWith((params) => ({
      sentences: requestedSenses(params).flatMap((s) =>
        Array.from({ length: s.count }, (_, i) => validSentence(s, i, s.senseId === sense("Bus") ? [] : [sense("Bus")])),
      ),
    }));
    await addItems([sense("Bus"), sense("Zug"), sense("Haus")]);
    expect(await countOf(sense("Bus"))).toBe(SENTENCES_MAX);
    expect(await countOf(sense("Zug"))).toBe(3);
    expect(await countOf(sense("Haus"))).toBe(0);
  });

  test("more sentences than asked for: only the missing ones are kept", async () => {
    fakeGemini.respondWith((params) => ({
      sentences: requestedSenses(params).flatMap((s) => [0, 1, 2, 3, 4, 5].map((i) => validSentence(s, i))),
    }));
    await addItems([sense("Haus")]);
    expect(await countOf(sense("Haus"))).toBe(3);
  });

  test("with MAX_SENTENCES reached no sentence is generated and the AI is not called", async () => {
    await addItems([sense("Arzt")]);
    sentenceLimits.total = await sentenceBank.total();
    fakeGemini.reset();
    fakeGemini.respondWith(sentencesAnswer);

    await addItems([sense("Bus"), sense("Zug")]);
    expect(sentenceCalls()).toHaveLength(0);
    expect(await sentenceBank.total()).toBe(3);
  });

  test("one sentence below MAX_SENTENCES: only one more is saved", async () => {
    sentenceLimits.total = 1;
    await addItems([sense("Bus")]);
    expect(sentenceCalls()).toHaveLength(1);
    expect(await sentenceBank.total()).toBe(1);
  });

  test("with the database above 70 % no sentence is generated", async () => {
    spyOn(databaseStorage, "size").mockResolvedValue({ sizeBytes: 0.71 * DB_LIMIT_BYTES, limitBytes: DB_LIMIT_BYTES, usage: 0.71 });
    await addItems([sense("Bus"), sense("Zug")]);
    expect(sentenceCalls()).toHaveLength(0);
    const rows = await db.select().from(sentenceSenses).where(inArray(sentenceSenses.senseId, [sense("Bus"), sense("Zug")]));
    expect(rows).toHaveLength(0);
    const [job] = await db.select().from(aiJobs).where(eq(aiJobs.kind, SENTENCES_JOB_KIND));
    expect(job).toMatchObject({ status: "done", result: { created: 0, stopped: true } });
  });
});
