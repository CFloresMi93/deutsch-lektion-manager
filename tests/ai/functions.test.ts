// Global AI cache and the common AI function runner (AC-IA-02)
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { normalizeText } from "../../src/lib/text";
import { aiBrake, aiCache } from "../../src/db/_index";
import { aiCacheStore, cacheKey } from "../../src/ai/cache";
import { AiBadResponseError, defineAiFunction, runAiFunction } from "../../src/ai/functions";
import { aiQuota } from "../../src/ai/quota";
import { nextQuotaReset } from "../../src/ai/reset-time";
import { fakeGemini } from "../support/fake-gemini";
import { useFreshDatabase } from "../support/pglite-client";
import { createUser } from "../support/auth";

const echo = defineAiFunction({
  fn: "chat",
  quota: "chat",
  output: z.object({ answer: z.string() }),
  request: (text: string) => ({ contents: text, config: { maxOutputTokens: 500 } }),
  cacheParts: (text: string) => [normalizeText(text)],
});

const uncached = defineAiFunction({ ...echo, cacheParts: undefined });
const withoutQuota = defineAiFunction({ ...echo, fn: "enrich", quota: null });

let userId: string;
const chatUsed = async () => (await aiQuota.summary(userId)).functions.chat.used;

beforeAll(async () => {
  await useFreshDatabase();
  userId = (await createUser("Anna")).user.id;
});

beforeEach(async () => {
  clock.now = () => new Date("2026-12-08T20:00:00Z");
  await db.delete(aiCache);
  fakeGemini.reset();
  fakeGemini.respondWith({ answer: "Hallo" });
});

afterEach(async () => {
  clock.reset();
  fakeGemini.reset();
  await db.delete(aiBrake);
});

describe("AC-IA-02: cache and quota", () => {
  test("a cached answer spends no quota and does not call Gemini", async () => {
    const before = await chatUsed();
    const first = await runAiFunction(echo, "Wie geht's?", userId);
    expect(first).toEqual({ value: { answer: "Hallo" }, cached: false });
    expect(await chatUsed()).toBe(before + 1);
    expect(fakeGemini.calls).toHaveLength(1);

    const second = await runAiFunction(echo, "  wie   GEHT's ", userId);
    expect(second).toEqual({ value: { answer: "Hallo" }, cached: true });
    expect(await chatUsed()).toBe(before + 1);
    expect(fakeGemini.calls).toHaveLength(1);

    const [row] = await db.select().from(aiCache);
    expect(row).toMatchObject({ function: "chat", hits: 1, key: cacheKey("chat", ["wie geht's"]) });
  });

  test("a server error of the AI gives the unit back", async () => {
    const before = await chatUsed();
    fakeGemini.respondWith(() => {
      throw Object.assign(new Error("Internal error"), { status: 500 });
    });
    await expect(runAiFunction(echo, "Fehler", userId)).rejects.toThrow("Internal error");
    expect(await chatUsed()).toBe(before);
    expect(await db.select().from(aiCache)).toHaveLength(0);
  });

  test("two answers that do not fit the schema are AI_BAD_RESPONSE and spend nothing", async () => {
    const before = await chatUsed();
    fakeGemini.respondWith({ wrong: true });
    const error = await runAiFunction(echo, "Unsinn", userId).catch((e) => e);
    expect(error).toBeInstanceOf(AiBadResponseError);
    expect(error).toMatchObject({ status: 502, code: "AI_BAD_RESPONSE" });
    expect(fakeGemini.calls).toHaveLength(2);
    expect(await chatUsed()).toBe(before);
  });

  test("a bad shape followed by a good one succeeds with one unit", async () => {
    const before = await chatUsed();
    const answers = [{ wrong: true }, { answer: "Gut" }];
    fakeGemini.respondWith(() => answers.shift());
    const result = await runAiFunction(echo, "Zweiter Versuch", userId);
    expect(result.value).toEqual({ answer: "Gut" });
    expect(await chatUsed()).toBe(before + 1);
  });
});

describe("runner", () => {
  test("sends the output schema as JSON structured output, keeping the function settings", async () => {
    await runAiFunction(uncached, "Schema", userId);
    const config = fakeGemini.calls[0]!.config!;
    expect(config.responseMimeType).toBe("application/json");
    expect(config.maxOutputTokens).toBe(500);
    expect((config.responseSchema as any).properties.answer).toBeDefined();
  });

  test("without cache parts every call reaches the AI and spends a unit", async () => {
    const before = await chatUsed();
    await runAiFunction(uncached, "Noch einmal", userId);
    const again = await runAiFunction(uncached, "Noch einmal", userId);
    expect(again.cached).toBe(false);
    expect(fakeGemini.calls).toHaveLength(2);
    expect(await chatUsed()).toBe(before + 2);
  });

  test("with the brake active it is AI_UNAVAILABLE without calling Gemini, but cached answers are served", async () => {
    await runAiFunction(echo, "Vorher", userId);
    const now = clock.now();
    await db.insert(aiBrake).values({ id: 1, unavailableUntil: nextQuotaReset(now) });
    const before = await chatUsed();

    await expect(runAiFunction(echo, "Neu", userId)).rejects.toMatchObject({ status: 503, code: "AI_UNAVAILABLE" });
    expect((await runAiFunction(echo, "vorher", userId)).cached).toBe(true);
    expect(fakeGemini.calls).toHaveLength(1);
    expect(await chatUsed()).toBe(before);
  });

  test("a function without quota runs without a user", async () => {
    const result = await runAiFunction(withoutQuota, "Ohne Quote", null);
    expect(result.value).toEqual({ answer: "Hallo" });
  });
});

describe("cache store", () => {
  test("keys depend on the function and every part", () => {
    expect(cacheKey("chat", ["a"])).toBe(cacheKey("chat", ["a"]));
    expect(cacheKey("chat", ["a"])).not.toBe(cacheKey("review", ["a"]));
    expect(cacheKey("chat", ["a", "b"])).not.toBe(cacheKey("chat", ["ab"]));
    expect(cacheKey("chat", ["a"])).toMatch(/^[0-9a-f]{64}$/);
  });

  test("get counts hits and updates last_used_at; set replaces", async () => {
    const t0 = new Date("2026-12-08T20:00:00Z");
    const t1 = new Date("2026-12-08T21:00:00Z");
    await aiCacheStore.set("k", "review", { correct: false }, t0);
    await aiCacheStore.set("k", "review", { correct: true }, t0);
    expect(await aiCacheStore.get<{ correct: boolean }>("k", t1)).toEqual({ correct: true });
    expect(await aiCacheStore.get("missing", t1)).toBeUndefined();
    const [row] = await db.select().from(aiCache).where(eq(aiCache.key, "k"));
    expect(row!.hits).toBe(1);
    expect(row!.lastUsedAt.toISOString()).toBe(t1.toISOString());
  });

  test("trim keeps the most used rows up to the maximum", async () => {
    const base = Date.parse("2026-12-01T00:00:00Z");
    const rows = [
      { key: "a", hits: 5, lastUsedAt: new Date(base) },
      { key: "b", hits: 0, lastUsedAt: new Date(base + 3000) },
      { key: "c", hits: 2, lastUsedAt: new Date(base) },
      { key: "d", hits: 0, lastUsedAt: new Date(base + 1000) },
      { key: "e", hits: 2, lastUsedAt: new Date(base + 2000) },
    ];
    await db.insert(aiCache).values(rows.map((r) => ({ ...r, function: "chat", response: {} })));
    expect(await aiCacheStore.trim(3)).toBe(2);
    const kept = (await db.select({ key: aiCache.key }).from(aiCache)).map((r) => r.key).sort();
    expect(kept).toEqual(["a", "c", "e"]);
    expect(await aiCacheStore.trim(3)).toBe(0);
  });
});
