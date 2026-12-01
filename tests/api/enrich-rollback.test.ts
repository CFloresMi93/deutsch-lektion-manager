// F047: POST /words/enrich inserts the words through wordsService.insertRaw (a nested
// runInTransaction) and then the verb prepositions. If that later step fails, the
// words inserted by the nested transaction must be rolled back too.
import { afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { inArray } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { words } from "../../src/db/_index";
import { WordEnrichmentMapper } from "../../src/services/word-enrichment.mapper";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { fakeGemini } from "../support/fake-gemini";

let headers: Record<string, string>;

beforeAll(async () => {
  await useFreshDatabase();
  ({ headers } = await createUserWithApiKey());
});

afterEach(() => fakeGemini.reset());

const enrich = (word: string) =>
  apiRequest("/words/enrich", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ word }),
  });

const storedWords = async () =>
  (await db.select({ word: words.word }).from(words).where(inArray(words.word, ["warten", "Warten", "auf"])))
    .map((r) => r.word);

describe("F047: POST /words/enrich is all or nothing", () => {
  test("a failure in the preposition step leaves no loose words", async () => {
    const spy = spyOn(WordEnrichmentMapper, "extractVerbPrepositionRules").mockImplementation(() => {
      throw new Error("preposition step failed");
    });
    try {
      const res = await enrich("warten");
      expect(res.status).toBe(500);
      expect(((await res.json()) as any).code).toBe("INTERNAL_ERROR");
    } finally {
      spy.mockRestore();
    }
    expect(await storedWords()).toEqual([]);
  });

  test("the same request succeeds afterwards and stores everything", async () => {
    const res = await enrich("warten");
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data.source).toBe("ai");
    expect((await storedWords()).sort()).toEqual(["Warten", "auf", "warten"]);
  });
});
