// Lexeme save service (T028): reuse by (lemma, pos, signature), new senses appended
// at the end keeping the old ids, one transaction, and the AC-MODELO-04 invariants.
import { beforeAll, describe, expect, test } from "bun:test";
import { asc, eq } from "drizzle-orm";
import { useFreshDatabase } from "../support/pglite-client";
import { db } from "../../src/lib/client";
import { lexemes, nounForms } from "../../src/db/models/lexemes";
import { senses } from "../../src/db/models/senses";
import { AppError } from "../../src/lib/appError";
import { lexemesService, signatureOf, type LexemeInput } from "../../src/services/lexemes.service";
import type { SenseDraft } from "../../src/ai/validate/lexeme";
import { toLexemeInput } from "../support/seed";

const sense = (translations: string[], extra: Partial<SenseDraft> = {}): SenseDraft => ({
  translations,
  note: null,
  reflexive: "none",
  preposition: null,
  auxiliary: null,
  exampleDe: null,
  exampleEs: null,
  ...extra,
});

const auf: LexemeInput = {
  lemma: "auf", pos: "preposition", noun: null, verb: null, adjective: null,
  preposition: { governedCase: "two-way", contractions: { das: "aufs" } },
  senses: [sense(["sobre"])],
};

const verlassen = (senseList: SenseDraft[]): LexemeInput => ({
  lemma: "verlassen", pos: "verb", noun: null, adjective: null,
  verb: { present2sg: "verlässt", present3sg: "verlässt", preterite3sg: "verließ", participle: "verlassen", auxiliary: "haben", separablePrefix: null, verbClass: "strong" },
  senses: senseList,
});

const bank = (plural: string | null, extra: Partial<NonNullable<LexemeInput["noun"]>> = {}): LexemeInput => ({
  lemma: "Bank", pos: "noun", verb: null, adjective: null,
  noun: { gender: "e", plural, genitiveSingular: "Bank", number: "both", nDeclension: false, ...extra },
  senses: [sense(["banco"])],
});

async function sensesOf(lexemeId: string) {
  return db.select().from(senses).where(eq(senses.lexemeId, lexemeId)).orderBy(asc(senses.order));
}

async function expectInvalid(promise: Promise<unknown>, fragment: string) {
  const error = await promise.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe("INVALID_LEXEME");
  expect((error as AppError).status).toBe(422);
  expect((error as AppError).message).toContain(fragment);
}

describe("lexemesService.save", () => {
  beforeAll(async () => {
    await useFreshDatabase();
    await lexemesService.save(auf);
  });

  test("reuses the lexeme and appends only new senses, keeping the old ids", async () => {
    const first = await lexemesService.save(verlassen([sense(["abandonar", "dejar"])]));
    expect(first.created).toBe(true);

    const second = await lexemesService.save(verlassen([
      sense(["dejar"]),
      sense(["confiar en"], { reflexive: "accusative", preposition: { word: "auf", case: "accusative" } }),
    ]));
    expect(second.created).toBe(false);
    expect(second.lexemeId).toBe(first.lexemeId);
    expect(second.senseIds[0]).toBe(first.senseIds[0]!);

    const rows = await sensesOf(first.lexemeId);
    expect(rows.map((r) => [r.id, r.order])).toEqual([[first.senseIds[0]!, 0], [second.senseIds[1]!, 1]]);
    expect(rows[1]!.reflexive).toBe("accusative");
    expect(rows[1]!.prepCase).toBe("accusative");
    const [aufRow] = await db.select().from(lexemes).where(eq(lexemes.lemma, "auf"));
    expect(rows[1]!.prepLexemeId).toBe(aufRow!.id);
    expect(await db.select().from(lexemes).where(eq(lexemes.lemma, "verlassen"))).toHaveLength(1);
  });

  test("same use without a common translation is a new sense at the end", async () => {
    const saved = await lexemesService.save(verlassen([sense(["salir de"])]));
    const rows = await sensesOf(saved.lexemeId);
    expect(rows.at(-1)!.id).toBe(saved.senseIds[0]!);
    expect(rows.at(-1)!.order).toBe(rows.length - 1);
  });

  test("two Bank homographs are two lexemes (signature gender|plural)", async () => {
    const baenke = await lexemesService.save(bank("Bänke"));
    const banken = await lexemesService.save(bank("Banken"));
    expect(baenke.lexemeId).not.toBe(banken.lexemeId);
    expect(signatureOf(bank("Bänke"))).toBe("e|Bänke");
    const again = await lexemesService.save(bank("Bänke"));
    expect(again).toEqual({ lexemeId: baenke.lexemeId, created: false, senseIds: baenke.senseIds });
  });

  test("rejects a noun with number both and no gender or no plural (AC-MODELO-04)", async () => {
    await expectInvalid(lexemesService.save({ ...bank("Bänke", { gender: null }), lemma: "Bonk" }), "noun.gender: required when number is both");
    await expectInvalid(lexemesService.save({ ...bank(null), lemma: "Bonk" }), "noun.plural: required when number is both");
    expect(await db.select().from(lexemes).where(eq(lexemes.lemma, "Bonk"))).toHaveLength(0);
  });

  test("rejects a sense with a preposition but no case (AC-MODELO-04)", async () => {
    const broken = sense(["confiar en"], { preposition: { word: "auf", case: null as never } });
    await expectInvalid(lexemesService.save({ ...verlassen([broken]), lemma: "vertrauen" }), "senses[0].preposition: needs both the preposition and its case");
  });

  test("rejects grammar of another pos and empty or too many translations", async () => {
    await expectInvalid(lexemesService.save({ ...auf, lemma: "hinter", pos: "adverb" }), "preposition: only allowed for pos preposition");
    await expectInvalid(lexemesService.save(verlassen([sense([])])), "senses[0].translations: 1 to 3");
    await expectInvalid(lexemesService.save(verlassen([sense(["a", "b", "c", "d"])])), "senses[0].translations: 1 to 3");
  });

  test("an unknown preposition is a clear error and saveMany rolls back the whole batch", async () => {
    const before = (await db.select().from(lexemes)).length;
    const error = await lexemesService
      .saveMany([
        { ...bank("Bänke"), lemma: "Tisch", noun: { gender: "r", plural: "Tische", genitiveSingular: "Tisches", number: "both", nDeclension: false } },
        { ...verlassen([sense(["pensar en"], { preposition: { word: "entgegen", case: "dative" } })]), lemma: "denken" },
      ])
      .catch((e: unknown) => e);
    expect((error as AppError).code).toBe("UNKNOWN_PREPOSITION");
    expect((error as AppError).message).toBe("Unknown preposition «entgegen»");
    expect(await db.select().from(lexemes)).toHaveLength(before);
    expect(await db.select().from(nounForms).innerJoin(lexemes, eq(lexemes.id, nounForms.lexemeId)).where(eq(lexemes.lemma, "Tisch"))).toHaveLength(0);
  });

  test("toLexemeInput fills the optional fixture fields", () => {
    const input = toLexemeInput({ lemma: "heute", pos: "adverb", senses: [{ key: "heute", translations: ["hoy"] }] });
    expect(input).toEqual({
      lemma: "heute", pos: "adverb", noun: null, verb: null, adjective: null, preposition: null, conjunction: null,
      senses: [sense(["hoy"])],
    });
  });
});
