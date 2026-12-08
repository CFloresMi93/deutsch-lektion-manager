// Global AI brake (specs/ia-control.md AC-IA-04): every model out of daily quota
// stops the AI until the next Pacific midnight, stored in the database.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { aiBrake } from "../../src/db/_index";
import { GeminiClient } from "../../src/ai/client";
import { modelsFor } from "../../src/ai/models";
import { aiBrakeState } from "../../src/ai/brake";
import { EVAL_CASES } from "../support/enrich-evals";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { fakeGemini } from "../support/fake-gemini";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

const NOW = "2026-12-08T22:00:00Z";
const RESET = "2026-12-09T08:00:00.000Z";

let anna: User;

const at = (iso: string) => {
  clock.now = () => new Date(iso);
};

/** The shape of the SDK error for a model whose daily quota is used up. */
function quotaExhausted(): never {
  throw Object.assign(
    new Error('{"error":{"code":429,"message":"Quota exceeded: GenerateRequestsPerDayPerProjectPerModel","status":"RESOURCE_EXHAUSTED"}}'),
    { status: 429 },
  );
}

async function enrich(word: string) {
  const res = await apiRequest("/words/enrich", {
    method: "POST",
    headers: { ...anna.headers, "content-type": "application/json" },
    body: JSON.stringify({ word, context: null }),
  });
  return { status: res.status, body: (await res.json()) as any };
}

async function quotaAvailable() {
  const res = await apiRequest("/ai/quota", { headers: anna.headers });
  return ((await res.json()) as any).data.available as boolean;
}

async function statusAvailable() {
  const res = await apiRequest("/status");
  return ((await res.json()) as any).data.ai.available as boolean;
}

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
});
beforeEach(async () => {
  await db.delete(aiBrake);
  fakeGemini.reset();
  at(NOW);
});
afterEach(() => clock.reset());
afterAll(() => fakeGemini.reset());

describe("AC-IA-04: global brake", () => {
  test("RESOURCE_EXHAUSTED on every model: 503 without Gemini, unavailable until Pacific midnight, then back", async () => {
    fakeGemini.respondWith(quotaExhausted);

    const first = await enrich("verlassen");
    expect(first.status).toBe(503);
    expect(first.body.code).toBe("AI_UNAVAILABLE");
    // Every model of the enrich list was tried once, then the brake was stored
    expect(fakeGemini.calls.map((c) => c.model)).toEqual(modelsFor("enrich").map((m) => `models/${m}`));
    const [row] = await db.select().from(aiBrake);
    expect(row!.unavailableUntil.toISOString()).toBe(RESET);

    // The next AI request does not reach Gemini
    fakeGemini.reset();
    const second = await enrich("verlassen");
    expect(second.status).toBe(503);
    expect(second.body.code).toBe("AI_UNAVAILABLE");
    expect(fakeGemini.calls).toHaveLength(0);
    expect(await quotaAvailable()).toBe(false);
    expect(await statusAvailable()).toBe(false);

    // A second before the reset it is still resting
    at("2026-12-09T07:59:59Z");
    expect(await quotaAvailable()).toBe(false);

    // After the simulated Pacific midnight the AI is used again
    at("2026-12-09T08:00:01Z");
    expect(await quotaAvailable()).toBe(true);
    expect(await statusAvailable()).toBe(true);
    fakeGemini.respondWith(structuredClone(EVAL_CASES.find((c) => c.input === "verlassen")!.correct as object));
    const third = await enrich("verlassen");
    expect(third.status).toBe(200);
    expect(third.body.data.source).toBe("ai");
    expect(fakeGemini.calls).toHaveLength(1);
  });

  test("words already in the database are still served while the brake is active", async () => {
    await aiBrakeState.activate();
    const res = await enrich("mit");
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe("database");
    expect(fakeGemini.calls).toHaveLength(0);
  });

  test("a model with quota left keeps the AI available", async () => {
    const [firstModel] = modelsFor("enrich");
    fakeGemini.respondWith((params) => (params.model === `models/${firstModel}` ? quotaExhausted() : { analysis: "", entries: [] }));
    // A fresh client: the model cooldowns of the shared one must not leak to other files
    const text = await new GeminiClient().generateText("enrich", { contents: "x" });
    expect(JSON.parse(text)).toEqual({ analysis: "", entries: [] });
    expect(await aiBrakeState.isAvailable()).toBe(true);
  });

  test("a per-minute rate limit does not activate the brake", async () => {
    fakeGemini.respondWith((params) => {
      if (params.model === `models/${modelsFor("review")[0]}`) {
        throw Object.assign(new Error("RESOURCE_EXHAUSTED: GenerateRequestsPerMinutePerProjectPerModel"), { status: 429 });
      }
      return { ok: true };
    });
    await new GeminiClient().generateText("review", { contents: "x" });
    expect(await aiBrakeState.isAvailable()).toBe(true);
  });
});
