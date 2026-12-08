// POST /words/enrich v2 (specs/enriquecimiento.md AC-ENRIQ-01 to 05 and 07, AC-PRUEBAS-08)
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { count, eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { lexemes } from "../../src/db/models/lexemes";
import { lexemesService } from "../../src/services/lexemes.service";
import type { EnrichEntry } from "../../src/ai/schemas/enrich";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { fakeGemini } from "../support/fake-gemini";
import { EVAL_CASES } from "../support/enrich-evals";
import verlassenExample from "../../specs/ejemplos-api/enrich-verlassen.json";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;
type Output = { analysis: string; entries: EnrichEntry[] };

let anna: User;

const evalCase = (input: string) => EVAL_CASES.find((c) => c.input === input)!;
const correctOutput = (input: string) => structuredClone(evalCase(input).correct) as Output;
const brokenOutput = (input: string) => structuredClone(evalCase(input).broken!.output) as Output;

async function enrich(word: string, context: string | null = null) {
  const res = await apiRequest("/words/enrich", {
    method: "POST",
    headers: { ...anna.headers, "content-type": "application/json" },
    body: JSON.stringify({ word, context }),
  });
  return { status: res.status, body: (await res.json()) as any };
}

/** Lexemes created by the app (the seeded closed classes are not counted). */
async function createdLexemes(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(lexemes).where(eq(lexemes.seeded, false));
  return row!.n;
}

/** Answers each call with the next output of the list (the last one repeats). */
function respondInTurn(...outputs: Output[]) {
  fakeGemini.respondWith(() => outputs[Math.min(fakeGemini.calls.length - 1, outputs.length - 1)]);
}

/** Copy of `value` with every `id`/`lexemeId` removed: ids are random UUIDs. */
const withoutIds = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (key, v) => (key === "id" || key === "lexemeId" ? undefined : v)));

beforeEach(async () => {
  await useFreshDatabase();
  fakeGemini.reset();
  anna = await createUserWithApiKey("Anna");
});
afterAll(() => fakeGemini.reset());

describe("AC-ENRIQ-01: closed-class forms and seeded lemmas without AI", () => {
  for (const [word, lemma, pos] of [
    ["dem", "der", "article"],
    ["mich", "ich", "pronoun"],
    ["mit", "mit", "preposition"],
    ["Dem", "der", "article"],
  ] as const) {
    test(`${word} returns the seeded ${pos} «${lemma}» from the database`, async () => {
      const res = await enrich(word);
      expect(res.status).toBe(200);
      expect(res.body.message).toBe("Words found");
      expect(res.body.data.source).toBe("database");
      expect(res.body.data.lexemes.map((l: any) => [l.lemma, l.pos])).toEqual([[lemma, pos]]);
      expect(fakeGemini.calls).toHaveLength(0);
    });
  }
});

describe("AC-ENRIQ-02 / AC-PRUEBAS-08: a new word goes to the AI once, then comes from the database", () => {
  test("verlassen matches enrich-verlassen.json and a second request needs no AI", async () => {
    fakeGemini.respondWith(correctOutput("verlassen"));
    const first = await enrich("verlassen");
    expect(first.status).toBe(200);
    expect(fakeGemini.calls).toHaveLength(1);
    // apiRequest already compared every key with the shared example; the values match too
    expect(withoutIds(first.body)).toEqual(withoutIds(verlassenExample.body));
    const [lexeme] = first.body.data.lexemes;
    expect(lexeme.senses[1].reflexive).toBe("accusative");
    expect(lexeme.senses[1].preposition).toMatchObject({ word: "auf", case: "accusative" });

    const second = await enrich("  Verlassen ");
    expect(second.status).toBe(200);
    expect(second.body.data.source).toBe("database");
    expect(second.body.data.lexemes).toEqual(first.body.data.lexemes);
    expect(fakeGemini.calls).toHaveLength(1);
  });

  test("the context goes to the AI with the word", async () => {
    fakeGemini.respondWith(correctOutput("Haus"));
    const res = await enrich("Haus", "Das Haus ist groß.");
    expect(res.body.data.source).toBe("ai");
    expect(fakeGemini.calls[0]!.contents).toContain('Context: "Das Haus ist groß."');
  });
});

describe("AC-ENRIQ-03: one retry per broken entry", () => {
  const withHaus = (output: Output): Output => ({ ...output, entries: [...output.entries, ...correctOutput("Haus").entries] });

  test("a participle without the separable prefix is retried once and dropped if it comes back broken", async () => {
    respondInTurn(withHaus(brokenOutput("aufstehen")), brokenOutput("aufstehen"));
    const res = await enrich("aufstehen");
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe("ai");
    expect(res.body.data.lexemes.map((l: any) => l.lemma)).toEqual(["Haus"]);
    expect(fakeGemini.calls).toHaveLength(2);
    expect(fakeGemini.calls[1]!.contents).toContain("failed validation");
    expect(await createdLexemes()).toBe(1);
  });

  test("a retry that comes back correct is saved", async () => {
    respondInTurn(withHaus(brokenOutput("aufstehen")), correctOutput("aufstehen"));
    const res = await enrich("aufstehen");
    expect(res.body.data.lexemes.map((l: any) => l.lemma).sort()).toEqual(["Haus", "aufstehen"]);
    const aufstehen = res.body.data.lexemes.find((l: any) => l.lemma === "aufstehen");
    expect(aufstehen.verb.participle).toBe("aufgestanden");
    expect(fakeGemini.calls).toHaveLength(2);
  });
});

describe("AC-ENRIQ-04: closed classes from the AI link the seeded lexeme", () => {
  test("con -> preposition mit returns the seeded mit and creates nothing", async () => {
    const before = await db.select({ n: count() }).from(lexemes);
    fakeGemini.respondWith({
      analysis: "Spanish con: German preposition mit.",
      entries: [{ lemma: "mit", pos: "preposition", noun: null, verb: null, adjective: null, senses: [] }],
    });
    const res = await enrich("con");
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe("ai");
    expect(res.body.data.lexemes.map((l: any) => [l.lemma, l.pos])).toEqual([["mit", "preposition"]]);
    expect(res.body.data.lexemes[0].preposition.governedCase).toBe("dative");
    expect(await db.select({ n: count() }).from(lexemes)).toEqual(before);
  });
});

describe("AC-ENRIQ-05: a new sense of an existing lexeme is appended", () => {
  test("verlassen stored with one sense gets the reflexive one at the end; the old id is kept", async () => {
    const [verlassen] = correctOutput("verlassen").entries;
    const saved = await lexemesService.save({ ...verlassen!, senses: [verlassen!.senses[0]!] });

    // Spanish input: not a stored lemma, so the AI answers and the lexeme is reused
    fakeGemini.respondWith(correctOutput("verlassen"));
    const res = await enrich("confiar");
    expect(res.body.data.source).toBe("ai");
    const [lexeme] = res.body.data.lexemes;
    expect(lexeme.id).toBe(saved.lexemeId);
    expect(lexeme.senses.map((s: any) => s.id)[0]).toBe(saved.senseIds[0]);
    expect(lexeme.senses.map((s: any) => [s.order, s.reflexive])).toEqual([
      [0, "none"],
      [1, "accusative"],
    ]);
    expect(await createdLexemes()).toBe(1);
  });
});

describe("AC-ENRIQ-07: no valid entry -> 404 WORD_NOT_FOUND and nothing saved", () => {
  test("entries: [] answers WORD_NOT_FOUND", async () => {
    fakeGemini.respondWith({ analysis: "Not a word.", entries: [] });
    const res = await enrich("xyzzy");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "No German word found for 'xyzzy'", code: "WORD_NOT_FOUND" });
    expect(await createdLexemes()).toBe(0);
  });

  test("when the models fail it answers WORD_NOT_FOUND", async () => {
    fakeGemini.respondWith(() => {
      throw new Error("model failure");
    });
    const res = await enrich("xyzzy");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("WORD_NOT_FOUND");
    expect(await createdLexemes()).toBe(0);
  });

  test("entries that stay broken after the retry save nothing", async () => {
    fakeGemini.respondWith(brokenOutput("aufstehen"));
    const res = await enrich("aufstehen");
    expect(res.status).toBe(404);
    expect(fakeGemini.calls).toHaveLength(2);
    expect(await createdLexemes()).toBe(0);
  });
});
