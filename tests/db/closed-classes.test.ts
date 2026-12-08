// Seeded closed classes (specs/modelo-datos.md, AC-MODELO-02, AC-MODELO-06): the data
// migration matches src/db/seed/closed-classes.ts and fills an empty database.
import { beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { conjunctionInfo, lexemes, prepositionInfo } from "../../src/db/models/lexemes";
import { senses } from "../../src/db/models/senses";
import {
  CLOSED_CLASSES,
  DECLINED_FORMS,
  closedClassKey,
  type LexemeKey,
} from "../../src/db/seed/closed-classes";
import { CLOSED_CLASSES_MIGRATION, closedClassesSql } from "../../src/db/seed/closed-classes-sql";
import { useFreshDatabase } from "../support/pglite-client";

const keyOf = (k: LexemeKey) => `${k.lemma}|${k.pos}|${k.signature}`;

async function seededRows() {
  const rows = await db
    .select({ lexeme: lexemes, sense: senses, preposition: prepositionInfo, conjunction: conjunctionInfo })
    .from(lexemes)
    .innerJoin(senses, eq(senses.lexemeId, lexemes.id))
    .leftJoin(prepositionInfo, eq(prepositionInfo.lexemeId, lexemes.id))
    .leftJoin(conjunctionInfo, eq(conjunctionInfo.lexemeId, lexemes.id))
    .where(eq(lexemes.seeded, true));
  return new Map(rows.map((r) => [keyOf(r.lexeme), r]));
}

beforeAll(async () => {
  await useFreshDatabase();
});

describe("closed classes migration", () => {
  test("the migration file is generated from src/db/seed/closed-classes.ts", async () => {
    const file = Bun.file(new URL(`../../${CLOSED_CLASSES_MIGRATION}`, import.meta.url));
    expect(await file.text()).toBe(closedClassesSql());
  });

  test("AC-MODELO-02: an empty database gets 5+ articles, 16+ pronouns, 33+ prepositions, 27+ conjunctions", async () => {
    const all = await db.select().from(lexemes).where(eq(lexemes.seeded, true));
    const count = (pos: string) => all.filter((l) => l.pos === pos).length;
    expect(count("article")).toBeGreaterThanOrEqual(5);
    expect(count("pronoun")).toBeGreaterThanOrEqual(16);
    expect(count("preposition")).toBeGreaterThanOrEqual(33);
    expect(count("conjunction")).toBeGreaterThanOrEqual(27);
  });

  test("every seeded lexeme matches the file: one sense, translations, note and grammar", async () => {
    const rows = await seededRows();
    expect(rows.size).toBe(CLOSED_CLASSES.length);
    for (const entry of CLOSED_CLASSES) {
      const row = rows.get(keyOf(closedClassKey(entry)));
      expect(row, entry.lemma).toBeDefined();
      expect(row!.sense).toMatchObject({ order: 0, translations: entry.translations, note: entry.note ?? null, ownerUserId: null });
      expect(row!.preposition ? { governedCase: row!.preposition.governedCase, contractions: row!.preposition.contractions } : undefined)
        .toEqual(entry.preposition);
      expect(row!.conjunction ? { wordOrder: row!.conjunction.wordOrder } : undefined).toEqual(entry.conjunction);
    }
    const senseCount = await db.select({ id: senses.id }).from(senses).innerJoin(lexemes, eq(lexemes.id, senses.lexemeId)).where(eq(lexemes.seeded, true));
    expect(senseCount.length).toBe(CLOSED_CLASSES.length);
  });

  test("AC-MODELO-06: zu is dative with zum/zur; in is two-way with im/ins", async () => {
    const preposition = async (lemma: string) => {
      const [row] = await db
        .select({ governedCase: prepositionInfo.governedCase, contractions: prepositionInfo.contractions })
        .from(prepositionInfo)
        .innerJoin(lexemes, eq(lexemes.id, prepositionInfo.lexemeId))
        .where(and(eq(lexemes.lemma, lemma), eq(lexemes.pos, "preposition")));
      return row;
    };
    expect(await preposition("zu")).toEqual({ governedCase: "dative", contractions: { dem: "zum", der: "zur" } });
    expect(await preposition("in")).toEqual({ governedCase: "two-way", contractions: { dem: "im", das: "ins" } });
  });

  test("all 16 contractions of the spec are seeded", () => {
    const contractions = CLOSED_CLASSES.flatMap((e) => Object.values(e.preposition?.contractions ?? {})).sort();
    expect(contractions).toEqual(
      ["am", "ans", "aufs", "beim", "durchs", "fürs", "hinters", "im", "ins", "übers", "ums", "unters", "vom", "vors", "zum", "zur"].sort(),
    );
  });

  test("ihr personal and ihr possessive are two lexemes; während and seit are preposition and conjunction", async () => {
    const lemmaRows = async (lemma: string) =>
      (await db.select().from(lexemes).where(and(eq(lexemes.lemma, lemma), eq(lexemes.seeded, true)))).map((l) => `${l.pos}|${l.signature}`).sort();
    expect(await lemmaRows("ihr")).toEqual(["pronoun|personal", "pronoun|possessive"]);
    expect(await lemmaRows("während")).toEqual(["conjunction|", "preposition|"]);
    expect(await lemmaRows("seit")).toEqual(["conjunction|", "preposition|"]);
  });
});

describe("declined forms", () => {
  test("every form resolves to a seeded lexeme", async () => {
    const rows = await seededRows();
    for (const [form, key] of DECLINED_FORMS) expect(rows.has(keyOf(key)), form).toBe(true);
  });

  test("the forms of the spec resolve to their lexeme", () => {
    const lemma = (form: string) => DECLINED_FORMS.get(form)?.lemma;
    for (const form of ["den", "dem", "des"]) expect(lemma(form)).toBe("der");
    for (const form of ["einen", "einem", "einer", "eines", "eine"]) expect(lemma(form)).toBe("ein");
    for (const form of ["keinen", "keinem", "keiner", "keines", "keine"]) expect(lemma(form)).toBe("kein");
    expect([lemma("mich"), lemma("mir"), lemma("dich"), lemma("dir"), lemma("ihn"), lemma("ihm"), lemma("uns"), lemma("euch")])
      .toEqual(["ich", "ich", "du", "du", "er", "er", "wir", "ihr"]);
    expect(DECLINED_FORMS.get("euch")?.signature).toBe("personal");
    for (const form of ["meinen", "meinem", "meiner", "meines", "meine"]) expect(lemma(form)).toBe("mein");
    expect([lemma("deinen"), lemma("seinem"), lemma("unsere"), lemma("euren"), lemma("Ihrem")]).toEqual(["dein", "sein", "unser", "euer", "Ihr"]);
    expect(DECLINED_FORMS.get("ihre")).toEqual({ lemma: "ihr", pos: "pronoun", signature: "possessive" });
  });
});
