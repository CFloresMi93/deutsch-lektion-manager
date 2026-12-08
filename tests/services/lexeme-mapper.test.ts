import { describe, expect, test } from "bun:test";
import collectionDetail from "../../specs/ejemplos-api/collection-detail.json";
import collectionItems from "../../specs/ejemplos-api/collection-items.json";
import enrichVerlassen from "../../specs/ejemplos-api/enrich-verlassen.json";
import searchBank from "../../specs/ejemplos-api/search-bank.json";
import { collectionItemSchema, lexemeSchema } from "../../src/contract/schemas";
import {
  type CollectionItem,
  type Lexeme,
  type LexemeHeader,
  type LexemeRecord,
  type SenseRecord,
  type Sense,
  toCollectionItem,
  toLexeme,
  toLexemeHeader,
  toSense,
} from "../../src/services/lexeme.mapper";

const OWNER = "7414c7e9-cf9c-5687-813c-5527e1df0657";

/** Grammar rows of every class, used as stray rows that must never show up for another pos. */
const STRAY_ROWS = {
  noun: { gender: "r", plural: "X", genitiveSingular: "X", number: "both", nDeclension: false },
  verb: {
    present2sg: "x",
    present3sg: "x",
    preterite3sg: "x",
    participle: "x",
    auxiliary: "haben",
    separablePrefix: null,
    verbClass: "weak",
  },
  adjective: { comparative: null, superlative: null, declinable: true },
  preposition: { governedCase: "dative", contractions: {} },
  conjunction: { wordOrder: "coordinating" },
} as const;

/** Database rows (camelCase, with extra columns) that hold the same data as an API lexeme. */
function lexemeRecord(lexeme: LexemeHeader | Lexeme): LexemeRecord {
  const extra = { lexemeId: lexeme.id };
  const grammarRow = <T extends object>(value: T | null, stray: T) =>
    value ? { ...value, ...extra } : { ...stray, ...extra };
  return {
    lexeme: { id: lexeme.id, lemma: lexeme.lemma, pos: lexeme.pos, lemmaSearch: "x", seeded: false } as LexemeRecord["lexeme"],
    noun: grammarRow(lexeme.noun, STRAY_ROWS.noun),
    verb: grammarRow(lexeme.verb, STRAY_ROWS.verb),
    adjective: grammarRow(lexeme.adjective, STRAY_ROWS.adjective),
    preposition: grammarRow(lexeme.preposition, STRAY_ROWS.preposition),
    conjunction: grammarRow(lexeme.conjunction, STRAY_ROWS.conjunction),
  };
}

function senseRecord(sense: Sense): SenseRecord {
  return {
    id: sense.id,
    order: sense.order,
    translations: sense.translations,
    note: sense.note,
    reflexive: sense.reflexive,
    prepLexemeId: sense.preposition?.lexemeId ?? null,
    prepCase: sense.preposition?.case ?? null,
    prepLemma: sense.preposition?.word ?? null,
    auxOverride: sense.auxiliary,
    exampleDe: sense.exampleDe,
    exampleEs: sense.exampleEs,
    ownerUserId: sense.private ? OWNER : null,
  };
}

const exampleLexemes = [
  ...(enrichVerlassen.body.data.lexemes as Lexeme[]),
  ...(searchBank.body.data.lexemes as Lexeme[]),
];
const exampleItems = [
  ...(collectionItems.body.data.items as CollectionItem[]),
  ...(collectionDetail.body.data.items as CollectionItem[]),
];

describe("lexeme mapper (AC-MODELO-07)", () => {
  test.each(exampleLexemes.map((lexeme) => [lexeme.lemma, lexeme] as const))(
    "%s: rows map to exactly the example lexeme",
    (_lemma, expected) => {
      const senses = expected.senses.map(senseRecord).reverse();
      const mapped = toLexeme(lexemeRecord(expected), senses);

      expect(mapped).toStrictEqual(expected);
      expect(Object.keys(mapped)).toEqual(Object.keys(expected));
      expect(mapped.senses.map((sense) => Object.keys(sense))).toEqual(
        expected.senses.map((sense) => Object.keys(sense)),
      );
      expect(lexemeSchema.safeParse(mapped).success).toBe(true);
    },
  );

  test("senses come sorted by order", () => {
    const [verlassen] = exampleLexemes as [Lexeme];
    const senses = verlassen.senses.map((sense, index) => senseRecord({ ...sense, order: 5 - index }));
    expect(toLexeme(lexemeRecord(verlassen), senses).senses.map((sense) => sense.order)).toEqual([4, 5]);
  });

  test.each(exampleItems.map((item, index) => [`${item.lexeme.lemma} #${index}`, item] as const))(
    "%s: rows map to exactly the example collection item",
    (_name, expected) => {
      const mapped = toCollectionItem({
        collectionId: expected.collectionId,
        addedAt: new Date(expected.addedAt),
        lexeme: lexemeRecord(expected.lexeme),
        sense: senseRecord(expected.sense),
      });

      expect(mapped).toStrictEqual(expected);
      expect("senses" in mapped.lexeme).toBe(false);
      expect(collectionItemSchema.safeParse(mapped).success).toBe(true);
    },
  );

  test("pos without a grammar object have every grammar object null", () => {
    for (const pos of ["adverb", "pronoun", "article", "expression", "other"] as const) {
      const header = toLexemeHeader({
        lexeme: { id: "0142dc76-8e4a-5331-a605-c44ccc779617", lemma: "x", pos },
        ...STRAY_ROWS,
      });
      expect([header.noun, header.verb, header.adjective, header.preposition, header.conjunction]).toEqual([
        null,
        null,
        null,
        null,
        null,
      ]);
    }
  });

  test("a sense owned by a user is private", () => {
    const sense = senseRecord(exampleLexemes[0]!.senses[0]!);
    expect(toSense({ ...sense, ownerUserId: OWNER }).private).toBe(true);
  });

  test("broken rows fail loudly instead of producing a wrong shape", () => {
    expect(() =>
      toLexemeHeader({ lexeme: { id: "0142dc76-8e4a-5331-a605-c44ccc779617", lemma: "Haus", pos: "noun" } }),
    ).toThrow("has no noun row");
    const withPreposition = senseRecord(exampleLexemes[0]!.senses[1]!);
    expect(() => toSense({ ...withPreposition, prepCase: null })).toThrow("incomplete preposition");
    expect(() => toSense({ ...withPreposition, prepLemma: null })).toThrow("incomplete preposition");
  });
});
