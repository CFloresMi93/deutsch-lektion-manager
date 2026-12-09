// POST /ai/review (specs/frases.md AC-FRASES-08, 09 and 10): accepted answers
// without AI, AI review with the rework quota, global cache and accepted growth,
// 404, 429 and 503. Sentences are inserted straight into the bank.
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { aiBrake, aiUsage, sentences } from "../../src/db/_index";
import { DAILY_QUOTAS } from "../../src/ai/config";
import { modelsFor } from "../../src/ai/models";
import { REVIEW_SYSTEM_INSTRUCTION } from "../../src/ai/prompts/review";
import { nextQuotaReset, quotaDay } from "../../src/ai/reset-time";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { ACCEPTED_EXPLANATION } from "../../src/services/review.service";
import { apiRequest } from "../support/contract-request";
import { createUserWithApiKey } from "../support/auth";
import { fakeGemini } from "../support/fake-gemini";
import { useFreshDatabase } from "../support/pglite-client";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;
type ReviewBody = { message: string; data: { correct: boolean; explanation: string; added: boolean; cached: boolean } };

const NOW = new Date("2026-12-09T20:00:00Z");
const ES = "Hoy he esperado mucho tiempo al autobús.";
const DE = "Heute habe ich lange auf den Bus gewartet.";
const VERDICT_OK = { correct: true, explanation: "Correcta: «sehr lange» también expresa «mucho tiempo»." };
const VERDICT_KO = { correct: false, explanation: "Incorrecta: «warten» pide «auf» con acusativo." };

let anna: User;
let bruno: User;

async function insertSentence(accepted: string[] = [DE]): Promise<string> {
  const [row] = await db
    .insert(sentences)
    .values({ de: DE, es: ES, template: DE, slots: [], accepted })
    .returning({ id: sentences.id });
  return row!.id;
}

async function review(user: User, sentenceId: string, answer: string) {
  const res = await apiRequest("/ai/review", {
    method: "POST",
    headers: { ...user.headers, "content-type": "application/json" },
    body: JSON.stringify({ sentenceId, answer }),
  });
  return { status: res.status, body: (await res.json()) as ReviewBody & { code?: string } };
}

const acceptedOf = async (id: string) =>
  (await db.select({ accepted: sentences.accepted }).from(sentences).where(eq(sentences.id, id)))[0]!.accepted;

async function reworkUsed(user: User): Promise<number> {
  const rows = await db.select({ n: aiUsage.count, fn: aiUsage.function, userId: aiUsage.userId, day: aiUsage.day }).from(aiUsage);
  return rows.find((r) => r.userId === user.user.id && r.fn === "rework" && r.day === quotaDay(NOW))?.n ?? 0;
}

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("anna_review");
  bruno = await createUserWithApiKey("bruno_review");
});

beforeEach(() => {
  clock.now = () => new Date(NOW);
  fakeGemini.reset();
});

afterEach(async () => {
  clock.reset();
  await db.delete(aiBrake);
});

describe("AC-FRASES-08: an answer equal to an accepted one needs no AI", () => {
  test("other capitals, extra spaces and no final dot: correct without AI or quota", async () => {
    const id = await insertSentence();
    const res = await review(anna, id, "  heute habe ich  LANGE auf den Bus gewartet ");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ correct: true, explanation: ACCEPTED_EXPLANATION, added: false, cached: false });
    expect(fakeGemini.calls).toHaveLength(0);
    expect(await reworkUsed(anna)).toBe(0);
  });

  test("works even with the global brake active", async () => {
    await db.insert(aiBrake).values({ id: 1, unavailableUntil: nextQuotaReset(NOW) });
    const id = await insertSentence();
    const res = await review(anna, id, DE);
    expect(res.status).toBe(200);
    expect(res.body.data.correct).toBe(true);
  });
});

describe("AC-FRASES-09: AI review, accepted growth and global cache", () => {
  test("a new correct answer: shape of ai-review.json, added to accepted, one rework unit, flash-lite first", async () => {
    fakeGemini.respondWith(VERDICT_OK);
    const id = await insertSentence();
    const before = await reworkUsed(anna);
    const answer = "Heute habe ich sehr lange auf den Bus gewartet.";
    const res = await review(anna, id, answer);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "Review", data: { ...VERDICT_OK, added: true, cached: false } });
    expect(await acceptedOf(id)).toEqual([DE, answer]);
    expect(await reworkUsed(anna)).toBe(before + 1);
    const calls = fakeGemini.callsWith(REVIEW_SYSTEM_INSTRUCTION);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.model).toBe(`models/${modelsFor("review")[0]}`);
    expect(modelsFor("review")[0]).toContain("flash-lite");
    expect(JSON.parse(String(calls[0]!.contents))).toEqual({ es: ES, accepted: [DE], answer });

    // Now it is an accepted answer: no AI, no cache
    fakeGemini.reset();
    const again = await review(bruno, id, answer.toLowerCase());
    expect(again.body.data).toEqual({ correct: true, explanation: ACCEPTED_EXPLANATION, added: false, cached: false });
    expect(fakeGemini.calls).toHaveLength(0);
  });

  test("with 4 accepted a correct answer is not added; another user gets it from the cache without quota", async () => {
    fakeGemini.respondWith(VERDICT_OK);
    const full = [DE, "Ich habe heute lange auf den Bus gewartet.", "Heute wartete ich lange auf den Bus.", "Lange habe ich heute auf den Bus gewartet."];
    const id = await insertSentence(full);
    const answer = "Heute habe ich sehr lange auf den Bus gewartet";
    const first = await review(anna, id, answer);
    expect(first.body.data).toEqual({ ...VERDICT_OK, added: false, cached: false });
    expect(await acceptedOf(id)).toEqual(full);

    fakeGemini.reset();
    const brunoBefore = await reworkUsed(bruno);
    const second = await review(bruno, id, "heute habe ich SEHR lange auf den Bus gewartet!");
    expect(second.status).toBe(200);
    expect(second.body.data).toEqual({ ...VERDICT_OK, added: false, cached: true });
    expect(fakeGemini.calls).toHaveLength(0);
    expect(await reworkUsed(bruno)).toBe(brunoBefore);
  });

  test("a wrong answer is not added and is cached too", async () => {
    fakeGemini.respondWith(VERDICT_KO);
    const id = await insertSentence();
    const answer = "Heute habe ich lange auf dem Bus gewartet.";
    const res = await review(anna, id, answer);
    expect(res.body.data).toEqual({ ...VERDICT_KO, added: false, cached: false });
    expect(await acceptedOf(id)).toEqual([DE]);

    fakeGemini.reset();
    const cached = await review(bruno, id, answer);
    expect(cached.body.data).toEqual({ ...VERDICT_KO, added: false, cached: true });
    expect(fakeGemini.calls).toHaveLength(0);
  });

  test("the same answer for another sentence is not taken from the cache", async () => {
    fakeGemini.respondWith(VERDICT_KO);
    const answer = "Heute habe ich lange am Bus gewartet.";
    await review(anna, await insertSentence(), answer);
    const res = await review(anna, await insertSentence(), answer);
    expect(res.body.data.cached).toBe(false);
    expect(fakeGemini.callsWith(REVIEW_SYSTEM_INSTRUCTION)).toHaveLength(2);
  });

  test("an explanation over 140 characters is rejected twice: 502 and the unit is given back", async () => {
    fakeGemini.respondWith({ correct: true, explanation: "x".repeat(141) });
    const id = await insertSentence();
    const before = await reworkUsed(anna);
    const res = await review(anna, id, "Heute wartete ich sehr lange auf den Bus.");
    expect(res.status).toBe(502);
    expect(res.body.code).toBe("AI_BAD_RESPONSE");
    expect(await reworkUsed(anna)).toBe(before);
    expect(await acceptedOf(id)).toEqual([DE]);
  });
});

describe("AC-FRASES-10: 404, 429 and 503", () => {
  test("an unknown sentence answers 404 NOT_FOUND", async () => {
    const res = await review(anna, "0193a5f0-0000-7000-8000-000000000000", DE);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
    expect(fakeGemini.calls).toHaveLength(0);
  });

  test("with the rework quota spent it answers 429 QUOTA_EXCEEDED without calling Gemini", async () => {
    const user = await createUserWithApiKey("carla_review");
    await db
      .insert(aiUsage)
      .values({ userId: user.user.id, day: quotaDay(NOW), function: "rework", count: DAILY_QUOTAS.rework })
      .onConflictDoUpdate({ target: [aiUsage.userId, aiUsage.day, aiUsage.function], set: { count: sql`${DAILY_QUOTAS.rework}` } });
    const res = await review(user, await insertSentence(), "Heute habe ich lang auf den Bus gewartet.");
    expect(res.status).toBe(429);
    expect(res.body.code).toBe("QUOTA_EXCEEDED");
    expect(fakeGemini.calls).toHaveLength(0);
  });

  test("with the global brake it answers 503 AI_UNAVAILABLE without calling Gemini or spending", async () => {
    await db.insert(aiBrake).values({ id: 1, unavailableUntil: nextQuotaReset(NOW) });
    const before = await reworkUsed(bruno);
    const res = await review(bruno, await insertSentence(), "Heute habe ich ewig auf den Bus gewartet.");
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("AI_UNAVAILABLE");
    expect(fakeGemini.calls).toHaveLength(0);
    expect(await reworkUsed(bruno)).toBe(before);
  });

  test("an empty or too long answer and a non-uuid sentenceId are 400", async () => {
    const id = await insertSentence();
    for (const body of [{ sentenceId: id, answer: "  " }, { sentenceId: id, answer: "a".repeat(301) }, { sentenceId: "x", answer: DE }]) {
      const res = await apiRequest("/ai/review", {
        method: "POST",
        headers: { ...anna.headers, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(400);
    }
  });
});
