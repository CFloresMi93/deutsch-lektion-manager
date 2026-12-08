// AC-ENRIQ-09: model lists per function live in src/ai/models.ts; enrichment
// starts with a Flash model, chat with a flash-lite, all from the free list.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
  FLASH_LITE_MODELS,
  FLASH_MODELS,
  FREE_MODELS,
  MODELS_BY_FUNCTION,
  modelsFor,
} from "../../src/ai/models";
import { GeminiClient, geminiClient } from "../../src/ai/client";
import { buildEnrichRequest } from "../../src/ai/prompts/enrich";
import { fakeGemini } from "../support/fake-gemini";

const isLite = (m: string) => m.includes("flash-lite");
const isFlash = (m: string) => m.includes("flash") && !isLite(m);

describe("models per function", () => {
  test("the free list is the current backend list", () => {
    expect([...FREE_MODELS].sort()).toEqual(
      [
        "gemini-2.5-flash",
        "gemini-3.5-flash",
        "gemini-3.6-flash",
        "gemini-3-flash-preview",
        "gemini-3.1-flash-lite",
        "gemini-3.5-flash-lite",
      ].sort(),
    );
    expect(FLASH_MODELS.every(isFlash)).toBe(true);
    expect(FLASH_LITE_MODELS.every(isLite)).toBe(true);
  });

  test("every function uses only free models, each once", () => {
    for (const models of Object.values(MODELS_BY_FUNCTION)) {
      expect(models.every((m) => FREE_MODELS.includes(m))).toBe(true);
      expect(new Set(models).size).toBe(models.length);
      expect(models.length).toBe(FREE_MODELS.length);
    }
  });

  test("enrichment, corrections and collections: Flash first, then flash-lite", () => {
    for (const fn of ["enrich", "corrections", "collections"] as const) {
      expect(modelsFor(fn)).toEqual([...FLASH_MODELS, ...FLASH_LITE_MODELS]);
    }
  });

  test("chat and review: flash-lite first", () => {
    for (const fn of ["chat", "review"] as const) {
      expect(modelsFor(fn)).toEqual([...FLASH_LITE_MODELS, ...FLASH_MODELS]);
    }
  });
});

describe("client fallback", () => {
  beforeEach(() => fakeGemini.reset());
  afterAll(() => fakeGemini.reset());

  test("enrichment calls Gemini with a Flash model first", async () => {
    await geminiClient.generateText("enrich", buildEnrichRequest("warten"));
    expect(fakeGemini.calls[0]!.model).toBe(`models/${FLASH_MODELS[0]}`);
  });

  test("a model that no longer exists is skipped from then on", async () => {
    const client = new GeminiClient();
    const tried: string[] = [];
    const result = await client.executeWithFallback("chat", async (model) => {
      tried.push(model);
      if (model === FLASH_LITE_MODELS[0]) throw Object.assign(new Error("gone"), { status: 404 });
      return model;
    });
    expect(result).toBe(FLASH_LITE_MODELS[1]);
    expect(tried).toEqual([FLASH_LITE_MODELS[0], FLASH_LITE_MODELS[1]]);

    tried.length = 0;
    await client.executeWithFallback("chat", async (model) => {
      tried.push(model);
      return model;
    });
    expect(tried).toEqual([FLASH_LITE_MODELS[1]]);
  });

  test("any other error is thrown without trying more models", async () => {
    const client = new GeminiClient();
    let calls = 0;
    await expect(
      client.executeWithFallback("enrich", async () => {
        calls++;
        throw new Error("bad request");
      }),
    ).rejects.toThrow("bad request");
    expect(calls).toBe(1);
  });
});
