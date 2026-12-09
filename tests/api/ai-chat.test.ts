// POST /ai/chat (specs/minichat.md AC-CHAT-01 to 07, specs/ia-control.md
// AC-IA-01 on the real route): translate and explain with the fake Gemini,
// global cache without `previous`, limits, model and prompt settings, one
// retry then 502 with the unit given back, and the daily chat quota.
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import translateExample from "../../specs/ejemplos-api/ai-chat-translate.json";
import explainExample from "../../specs/ejemplos-api/ai-chat-explain.json";
import { aiUsage } from "../../src/db/_index";
import { DAILY_QUOTAS } from "../../src/ai/config";
import { modelsFor } from "../../src/ai/models";
import { CHAT_SYSTEM_INSTRUCTIONS } from "../../src/ai/prompts/chat";
import { quotaDay } from "../../src/ai/reset-time";
import { wordCount } from "../../src/ai/schemas/chat";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { apiRequest } from "../support/contract-request";
import { createUserWithApiKey } from "../support/auth";
import { fakeGemini } from "../support/fake-gemini";
import { useFreshDatabase } from "../support/pglite-client";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

const NOW = new Date("2026-12-09T20:00:00Z");
const TRANSLATE_TEXT = "Mañana tengo que llamar al médico.";
const EXPLAIN_TEXT = "¿Por qué se dice «mit dem Zug» y no «mit den Zug»?";

/** AI output of an example: its `data` without the fields the backend adds. */
function aiOutputOf(example: { body: { data: Record<string, unknown> } }) {
  const { mode: _mode, cached: _cached, ...output } = example.body.data;
  return output;
}
const TRANSLATION = aiOutputOf(translateExample);
const EXPLANATION = aiOutputOf(explainExample);

let anna: User;
let bruno: User;

async function chat(user: User, body: Record<string, unknown>) {
  const res = await apiRequest("/ai/chat", {
    method: "POST",
    headers: { ...user.headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

async function chatUsed(user: User): Promise<number> {
  const rows = await db.select().from(aiUsage);
  return rows.find((r) => r.userId === user.user.id && r.function === "chat" && r.day === quotaDay(NOW))?.count ?? 0;
}

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("anna_chat");
  bruno = await createUserWithApiKey("bruno_chat");
});

beforeEach(() => {
  clock.now = () => new Date(NOW);
  fakeGemini.reset();
});

afterEach(() => clock.reset());

describe("AC-CHAT-01 and 02: shapes of the examples", () => {
  test("translate returns the shape of ai-chat-translate.json and spends one chat unit", async () => {
    fakeGemini.respondWith(TRANSLATION);
    const before = await chatUsed(anna);
    const res = await chat(anna, { mode: "translate", text: TRANSLATE_TEXT });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(translateExample.body);
    expect(res.body.data.sourceLanguage).toBe("es");
    expect(await chatUsed(anna)).toBe(before + 1);
  });

  test("explain about «mit dem Zug» returns the shape of ai-chat-explain.json", async () => {
    fakeGemini.respondWith(EXPLANATION);
    const res = await chat(anna, { mode: "explain", text: EXPLAIN_TEXT, previous: null });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(explainExample.body);
  });
});

describe("AC-CHAT-03: global cache by mode and normalized text, never with previous", () => {
  test("other capitals and spaces come from the cache without Gemini or quota, for any user", async () => {
    fakeGemini.respondWith(TRANSLATION);
    const text = "Hoy necesito un café.";
    await chat(anna, { mode: "translate", text });
    fakeGemini.reset();

    const annaBefore = await chatUsed(anna);
    const brunoBefore = await chatUsed(bruno);
    const again = await chat(anna, { mode: "translate", text: "  HOY  necesito un   café " });
    const other = await chat(bruno, { mode: "translate", text: "hoy necesito un café" });
    for (const res of [again, other]) {
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ mode: "translate", ...TRANSLATION, cached: true });
    }
    expect(fakeGemini.calls).toHaveLength(0);
    expect(await chatUsed(anna)).toBe(annaBefore);
    expect(await chatUsed(bruno)).toBe(brunoBefore);
  });

  test("the same text in the other mode is not the same cache entry", async () => {
    fakeGemini.respondWith(TRANSLATION);
    await chat(anna, { mode: "translate", text: "Ich fahre mit dem Zug." });
    fakeGemini.respondWith(EXPLANATION);
    const res = await chat(anna, { mode: "explain", text: "Ich fahre mit dem Zug." });
    expect(res.body.data).toEqual({ mode: "explain", ...EXPLANATION, cached: false });
    expect(fakeGemini.calls).toHaveLength(2);
  });

  test("with previous the cache is neither read nor written", async () => {
    fakeGemini.respondWith(EXPLANATION);
    const previous = { text: EXPLAIN_TEXT, answer: explainExample.body.data.answer };
    const text = "¿Y con «zu»?";
    await chat(anna, { mode: "explain", text });
    const before = await chatUsed(anna);
    const followUp = await chat(anna, { mode: "explain", text, previous });
    expect(followUp.body.data.cached).toBe(false);
    const secondFollowUp = await chat(anna, { mode: "explain", text, previous });
    expect(secondFollowUp.body.data.cached).toBe(false);
    expect(fakeGemini.calls).toHaveLength(3);
    expect(await chatUsed(anna)).toBe(before + 2);
  });
});

describe("AC-CHAT-04: limits", () => {
  test.each([
    ["text of 301 characters", { mode: "translate", text: "a".repeat(301) }],
    ["previous.answer of 1501 characters", { mode: "explain", text: "¿Y?", previous: { text: "¿Qué?", answer: "a".repeat(1501) } }],
    ["previous.text of 301 characters", { mode: "explain", text: "¿Y?", previous: { text: "a".repeat(301), answer: "Sí." } }],
    ["empty text", { mode: "translate", text: "   " }],
    ["unknown mode", { mode: "chat", text: "Hallo" }],
  ])("%s -> 400 without Gemini", async (_name, body) => {
    const res = await chat(anna, body);
    expect(res.status).toBe(400);
    expect(fakeGemini.calls).toHaveLength(0);
  });

  test("text of 300 characters and previous.answer of 1500 are accepted", async () => {
    fakeGemini.respondWith(EXPLANATION);
    const res = await chat(anna, { mode: "explain", text: "a".repeat(300), previous: { text: "¿Qué?", answer: "a".repeat(1500) } });
    expect(res.status).toBe(200);
  });
});

describe("AC-CHAT-05 and 06: model, output cap, prompt length and content", () => {
  test.each(["translate", "explain"] as const)("%s: maxOutputTokens 500, flash-lite first, system prompt ≤ 300 words", async (mode) => {
    fakeGemini.respondWith(mode === "translate" ? TRANSLATION : EXPLANATION);
    await chat(anna, { mode, text: `Ein Satz für ${mode}.` });
    const calls = fakeGemini.callsWith(CHAT_SYSTEM_INSTRUCTIONS[mode]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.config?.maxOutputTokens).toBe(500);
    expect(calls[0]!.model).toBe(`models/${modelsFor("chat")[0]}`);
    expect(modelsFor("chat")[0]).toContain("flash-lite");
    expect(wordCount(CHAT_SYSTEM_INSTRUCTIONS[mode])).toBeLessThanOrEqual(300);
    expect(JSON.parse(String(calls[0]!.contents))).toEqual({ text: `Ein Satz für ${mode}.` });
  });

  test("with previous the content holds only that exchange and the new question", async () => {
    fakeGemini.respondWith(EXPLANATION);
    const previous = { text: EXPLAIN_TEXT, answer: explainExample.body.data.answer };
    await chat(anna, { mode: "explain", text: "¿Y con «zu»?", previous });
    expect(fakeGemini.calls).toHaveLength(1);
    expect(JSON.parse(String(fakeGemini.calls[0]!.contents))).toEqual({ previous, text: "¿Y con «zu»?" });
  });
});

describe("AC-CHAT-07: an answer that does not fit, twice", () => {
  test.each([
    ["translate", { translation: "Morgen..." }],
    ["explain", { answer: "palabra ".repeat(121).trim(), example: null }],
  ] as const)("%s -> 502 AI_BAD_RESPONSE after one retry, quota unchanged", async (mode, output) => {
    fakeGemini.respondWith(output);
    const before = await chatUsed(anna);
    const res = await chat(anna, { mode, text: `Otra frase rota de ${mode}.` });
    expect(res.status).toBe(502);
    expect(res.body.code).toBe("AI_BAD_RESPONSE");
    expect(fakeGemini.calls).toHaveLength(2);
    expect(await chatUsed(anna)).toBe(before);
  });

  test("a bad first answer and a good retry -> 200 with one unit", async () => {
    let call = 0;
    fakeGemini.respondWith(() => (call++ === 0 ? { nope: true } : EXPLANATION));
    const before = await chatUsed(anna);
    const res = await chat(anna, { mode: "explain", text: "¿Qué es el dativo?" });
    expect(res.status).toBe(200);
    expect(fakeGemini.calls).toHaveLength(2);
    expect(await chatUsed(anna)).toBe(before + 1);
  });
});

describe("AC-IA-01: daily chat quota on the real route", () => {
  test(`after ${DAILY_QUOTAS.chat} non-cached answers the next one is 429 without Gemini; another user still can`, async () => {
    const carla = await createUserWithApiKey("carla_chat");
    fakeGemini.respondWith(EXPLANATION);
    for (let i = 0; i < DAILY_QUOTAS.chat; i++) {
      const res = await chat(carla, { mode: "explain", text: `Pregunta número ${i}` });
      expect(res.status).toBe(200);
      expect(res.body.data.cached).toBe(false);
    }
    expect(await chatUsed(carla)).toBe(DAILY_QUOTAS.chat);
    fakeGemini.reset();
    fakeGemini.respondWith(EXPLANATION);

    const over = await chat(carla, { mode: "explain", text: "Pregunta número 100" });
    expect(over.status).toBe(429);
    expect(over.body.code).toBe("QUOTA_EXCEEDED");
    expect(fakeGemini.calls).toHaveLength(0);

    const other = await chat(bruno, { mode: "explain", text: "Pregunta número 100" });
    expect(other.status).toBe(200);
    expect(fakeGemini.calls).toHaveLength(1);
  }, 60_000);
});
