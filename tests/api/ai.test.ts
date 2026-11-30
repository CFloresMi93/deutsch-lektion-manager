import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { DEFAULT_GEMINI_OUTPUT, fakeGemini } from "../support/fake-gemini";

let headers: Record<string, string>;

beforeAll(async () => {
  await useFreshDatabase();
  ({ headers } = await createUserWithApiKey());
});

beforeEach(() => fakeGemini.reset());

const post = (path: string, body: unknown, extra: Record<string, string> = headers) =>
  apiRequest(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...extra },
    body: JSON.stringify(body),
  });

describe("AC-PRUEBAS-08: enrichment uses the fake Gemini", () => {
  test("POST /ai/enrich-word returns the fake output with one call", async () => {
    const res = await post("/ai/enrich-word", { word: "warten", context: "Ich warte auf dich" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.message).toBe("Word enriched successfully");
    expect(body.data).toEqual(DEFAULT_GEMINI_OUTPUT);

    expect(fakeGemini.calls).toHaveLength(1);
    const call = fakeGemini.calls[0]!;
    expect(String(call.contents)).toContain("warten");
    expect(String(call.contents)).toContain("Ich warte auf dich");
    expect(fakeGemini.realRequests).toBe(0);
  });

  test("POST /words/enrich stores the fake output and answers from the DB afterwards", async () => {
    const res = await post("/words/enrich", { word: "warten" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.source).toBe("ai");
    expect(fakeGemini.calls).toHaveLength(1);

    const verb = body.data.words.verbs.find((w: any) => w.word === "warten");
    const noun = body.data.words.nouns.find((w: any) => w.word === "Warten");
    expect(verb.meanings).toEqual(["esperar", "aguardar"]);
    expect(verb.perfectParticiple).toBe("gewartet");
    expect(verb.verbPrepositions).toMatchObject([
      { word: "auf", fixedCase: "accusative", governedCase: "two-way", originalMeaning: "sobre" },
    ]);
    expect(noun).toMatchObject({ gender: "s", meanings: ["espera"] });

    // Second request for the same word: served from the database, no new Gemini call
    const again = await post("/words/enrich", { word: "warten" });
    expect(again.status).toBe(200);
    expect(((await again.json()) as any).data.source).toBe("database");
    expect(fakeGemini.calls).toHaveLength(1);
    expect(fakeGemini.realRequests).toBe(0);
  });

  test("POST /words/enrich answers 404 when the fake returns no entries", async () => {
    fakeGemini.respondWith({ entries: [] });
    const res = await post("/words/enrich", { word: "xyzzyq" });
    expect(res.status).toBe(404);
    expect(fakeGemini.calls).toHaveLength(1);
  });

  test("each request makes exactly one Gemini call", async () => {
    fakeGemini.respondWith(({ contents }) => ({
      entries: [{
        type: "adverb",
        wordData: { word: String(contents).includes("doch") ? "doch" : "mal", meanings: ["sí"] },
        nounData: null, verbData: null, adjectiveData: null, conjunctionData: null, prepositionData: null,
      }],
    }));
    await post("/ai/enrich-word", { word: "doch" });
    await post("/ai/enrich-word", { word: "mal" });
    await post("/words/enrich", { word: "doch" });
    expect(fakeGemini.calls).toHaveLength(3);
  });

  test("validation and auth errors never reach Gemini", async () => {
    expect((await post("/ai/enrich-word", { context: "no word" })).status).toBe(400);
    expect((await post("/words/enrich", { word: 42 })).status).toBe(400);
    expect((await post("/ai/enrich-word", { word: "warten" }, {})).status).toBe(401);
    expect(fakeGemini.calls).toHaveLength(0);
  });
});
