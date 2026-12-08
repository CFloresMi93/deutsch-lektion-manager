// v2 test seeds (specs/pruebas.md "Datos", specs/modelo-datos.md "Datos"): the minimum
// vocabulary and the lexemes of specs/ejemplos-api/, saved through the lexeme service.
import { beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import {
  adjectiveForms,
  conjunctionInfo,
  lexemes,
  nounForms,
  prepositionInfo,
  verbForms,
} from "../../src/db/models/lexemes";
import { senses } from "../../src/db/models/senses";
import { useFreshDatabase } from "../support/pglite-client";
import { seedLexemes } from "../support/seed";
import { SEED_LEXEMES } from "../fixtures/lexemes";

let seeded: Awaited<ReturnType<typeof seedLexemes>>;

beforeAll(async () => {
  await useFreshDatabase();
  seeded = await seedLexemes();
});

const countPos = async (pos: string) => (await db.select().from(lexemes).where(eq(lexemes.pos, pos as never))).length;

describe("seed minimum of specs/pruebas.md", () => {
  test("6+ nouns of the three genders, one without plural", async () => {
    const nouns = await db.select().from(nounForms);
    expect(nouns.length).toBeGreaterThanOrEqual(6);
    expect(new Set(nouns.map((n) => n.gender).filter(Boolean))).toEqual(new Set(["r", "e", "s"]));
    expect(nouns.some((n) => n.plural === null && n.number === "singular")).toBe(true);
  });

  test("4+ verbs: irregular, separable, with a fixed preposition and with sein", async () => {
    const verbs = await db.select().from(verbForms);
    expect(verbs.length).toBeGreaterThanOrEqual(4);
    expect(verbs.some((v) => v.verbClass === "irregular")).toBe(true);
    expect(verbs.some((v) => v.separablePrefix !== null)).toBe(true);
    expect(verbs.some((v) => v.auxiliary === "sein")).toBe(true);
    const withPreposition = await db
      .select()
      .from(senses)
      .innerJoin(verbForms, eq(verbForms.lexemeId, senses.lexemeId));
    expect(withPreposition.some((r) => r.senses.prepLexemeId !== null)).toBe(true);
  });

  test("prepositions (accusative, dative, two-way), 2 adjectives, a conjunction and an adverb", async () => {
    const cases = (await db.select().from(prepositionInfo)).map((p) => p.governedCase);
    expect(cases).toEqual(expect.arrayContaining(["accusative", "dative", "two-way"]));
    expect((await db.select().from(adjectiveForms)).length).toBeGreaterThanOrEqual(2);
    expect((await db.select().from(conjunctionInfo)).length).toBeGreaterThanOrEqual(1);
    expect(await countPos("adverb")).toBeGreaterThanOrEqual(1);
  });
});

describe("lexemes of specs/ejemplos-api/", () => {
  test("every example lexeme and sense is seeded", () => {
    const keys = [
      "verlassen.abandonar", "verlassen.confiar", "Bank.banco", "Bank.entidad", "Arzt", "anrufen",
      "krank", "Leute", "fahren.ir", "fahren.conducir", "warten", "Bus", "Zug",
    ];
    for (const key of keys) expect(seeded.senseIds.get(key)).toBeString();
  });

  test("verlassen has two senses in order, the second reflexive with auf + accusative", async () => {
    const rows = await db.select().from(senses).where(eq(senses.lexemeId, seeded.lexemeIds.get("verlassen")!)).orderBy(senses.order);
    expect(rows.map((r) => r.translations)).toEqual([["abandonar", "dejar"], ["confiar en"]]);
    expect(rows[1]).toMatchObject({ reflexive: "accusative", prepLexemeId: seeded.lexemeIds.get("auf"), prepCase: "accusative" });
  });

  test("fixture prepositions and conjunctions reuse the seeded closed classes and their sense", async () => {
    const closed = SEED_LEXEMES.filter((e) => e.pos === "preposition" || e.pos === "conjunction");
    expect(closed.length).toBeGreaterThan(0);
    for (const entry of closed) {
      const lexemeId = seeded.lexemeIds.get(entry.lemma)!;
      const [lexeme] = await db.select().from(lexemes).where(eq(lexemes.id, lexemeId));
      expect(lexeme?.seeded, entry.lemma).toBe(true);
      expect(await db.select().from(senses).where(eq(senses.lexemeId, lexemeId)), entry.lemma).toHaveLength(1);
    }
  });

  test("seeding again reuses every lexeme and sense", async () => {
    const before = (await db.select().from(senses)).length;
    const lexemesBefore = (await db.select().from(lexemes)).length;
    const again = await seedLexemes();
    expect(again.senseIds).toEqual(seeded.senseIds);
    expect((await db.select().from(senses)).length).toBe(before);
    expect((await db.select().from(lexemes)).length).toBe(lexemesBefore);
  });
});
