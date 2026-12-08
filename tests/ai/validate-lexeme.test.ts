import { describe, expect, test } from "bun:test";
import {
  type LexemeDraft,
  type SenseDraft,
  mergeSenses,
  validateLexeme,
} from "../../src/ai/validate/lexeme";

const context = { prepositions: new Set(["auf", "an", "über", "mit"]) };

function sense(overrides: Partial<SenseDraft> = {}): SenseDraft {
  return {
    translations: ["abandonar"],
    note: null,
    reflexive: "none",
    preposition: null,
    auxiliary: null,
    exampleDe: null,
    exampleEs: null,
    ...overrides,
  };
}

function verb(overrides: Partial<LexemeDraft> = {}, forms: Partial<NonNullable<LexemeDraft["verb"]>> = {}): LexemeDraft {
  return {
    lemma: "verlassen",
    pos: "verb",
    noun: null,
    verb: {
      present2sg: "verlässt",
      present3sg: "verlässt",
      preterite3sg: "verließ",
      participle: "verlassen",
      auxiliary: "haben",
      separablePrefix: null,
      verbClass: "strong",
      ...forms,
    },
    adjective: null,
    senses: [sense()],
    ...overrides,
  };
}

function noun(forms: Partial<NonNullable<LexemeDraft["noun"]>> = {}, lemma = "Arzt"): LexemeDraft {
  return {
    lemma,
    pos: "noun",
    noun: {
      gender: "r",
      plural: "Ärzte",
      genitiveSingular: "Arztes",
      number: "both",
      nDeclension: false,
      ...forms,
    },
    verb: null,
    adjective: null,
    senses: [sense({ translations: ["médico"] })],
  };
}

function adjective(comparative: string | null, superlative: string | null): LexemeDraft {
  return {
    lemma: "krank",
    pos: "adjective",
    noun: null,
    verb: null,
    adjective: { comparative, superlative, declinable: true },
    senses: [sense({ translations: ["enfermo"] })],
  };
}

function errorsOf(draft: LexemeDraft): string[] {
  const result = validateLexeme(draft, context);
  return result.ok ? [] : result.errors;
}

describe("validateLexeme: general", () => {
  test("accepts a correct verb", () => {
    const result = validateLexeme(verb(), context);
    expect(result.ok).toBe(true);
  });

  test("rejects an empty lemma and a lexeme without senses", () => {
    expect(errorsOf(verb({ lemma: " " }))).toContain("lemma: must not be empty");
    expect(errorsOf(verb({ senses: [] }))).toContain("senses: at least one sense is required");
  });

  test("rejects grammar that does not match pos", () => {
    expect(errorsOf(verb({ verb: null }))).toContain("verb: required for pos verb");
    expect(errorsOf({ ...noun(), adjective: { comparative: null, superlative: null, declinable: false } })).toContain(
      "adjective: must be null for pos noun",
    );
  });
});

describe("validateLexeme: noun", () => {
  test("accepts a correct noun", () => {
    expect(errorsOf(noun())).toEqual([]);
  });

  test("gender must be r, e or s unless plural only", () => {
    expect(errorsOf(noun({ gender: null }))).toContain("noun.gender: must be r, e or s");
    expect(errorsOf(noun({ gender: "der" as never }))).toContain("noun.gender: must be r, e or s");
    expect(errorsOf(noun({ gender: null, number: "plural", genitiveSingular: null }, "Leute"))).toEqual([]);
  });

  test("plural and genitive without article", () => {
    expect(errorsOf(noun({ plural: "die Ärzte" }))).toContain("noun.plural: must not include an article");
    expect(errorsOf(noun({ genitiveSingular: "des Arztes" }))).toContain(
      "noun.genitiveSingular: must not include an article",
    );
  });

  test("plural required unless singular only", () => {
    expect(errorsOf(noun({ plural: null }))).toContain("noun.plural: required unless number is singular");
    expect(errorsOf(noun({ plural: null, number: "singular" }))).toEqual([]);
  });

  test("lemma starts with a capital letter", () => {
    expect(errorsOf(noun({}, "arzt"))).toContain("lemma: a noun starts with a capital letter");
    expect(errorsOf(noun({ gender: "s", plural: null, number: "singular", genitiveSingular: "Öls" }, "Öl"))).toEqual([]);
  });
});

describe("validateLexeme: verb", () => {
  test("every form is non-empty", () => {
    expect(errorsOf(verb({}, { participle: "" }))).toContain("verb.participle: must not be empty");
  });

  test("forms carry no pronoun", () => {
    expect(errorsOf(verb({}, { present3sg: "er verlässt" }))).toContain("verb.present3sg: must not include a pronoun");
    expect(errorsOf(verb({}, { present2sg: "du verlässt" }))).toContain("verb.present2sg: must not include a pronoun");
  });

  test("auxiliary is haben or sein", () => {
    expect(errorsOf(verb({}, { auxiliary: "werden" as never }))).toContain("verb.auxiliary: must be haben or sein");
  });

  const anrufen = (forms: Partial<NonNullable<LexemeDraft["verb"]>> = {}) =>
    verb(
      { lemma: "anrufen", senses: [sense({ translations: ["llamar por teléfono"] })] },
      {
        present2sg: "rufst an",
        present3sg: "ruft an",
        preterite3sg: "rief an",
        participle: "angerufen",
        separablePrefix: "an",
        ...forms,
      },
    );

  test("accepts a correct separable verb", () => {
    expect(errorsOf(anrufen())).toEqual([]);
  });

  test("separable: participle starts with the prefix", () => {
    expect(errorsOf(anrufen({ participle: "gerufen" }))).toContain("verb.participle: must start with the prefix «an»");
  });

  test("separable: finite forms end with the prefix", () => {
    expect(errorsOf(anrufen({ present3sg: "anruft" }))).toContain("verb.present3sg: must end with « an»");
    expect(errorsOf(anrufen({ present2sg: "rufst" }))).toContain("verb.present2sg: must end with « an»");
    expect(errorsOf(anrufen({ preterite3sg: "anrief" }))).toContain("verb.preterite3sg: must end with « an»");
  });

  test("separable: infinitive starts with the prefix", () => {
    expect(errorsOf(verb({ lemma: "rufen" }, { separablePrefix: "an", participle: "angerufen", present2sg: "rufst an", present3sg: "ruft an", preterite3sg: "rief an" }))).toContain(
      "lemma: must start with the separable prefix «an»",
    );
  });

  test("inseparable prefix: no ge before the prefix", () => {
    expect(errorsOf(verb({}, { participle: "geverlassen" }))).toContain(
      "verb.participle: no «ge» before the inseparable prefix «ver»",
    );
    expect(
      errorsOf(verb({ lemma: "bekommen" }, { participle: "gebekommen", present2sg: "bekommst", present3sg: "bekommt", preterite3sg: "bekam" })),
    ).toContain("verb.participle: no «ge» before the inseparable prefix «be»");
    expect(
      errorsOf(verb({ lemma: "bekommen" }, { participle: "bekommen", present2sg: "bekommst", present3sg: "bekommt", preterite3sg: "bekam" })),
    ).toEqual([]);
  });

  test("inseparable prefix after a separable one", () => {
    const vorbereiten = (participle: string) =>
      verb(
        { lemma: "vorbereiten" },
        { separablePrefix: "vor", participle, present2sg: "bereitest vor", present3sg: "bereitet vor", preterite3sg: "bereitete vor" },
      );
    expect(errorsOf(vorbereiten("vorbereitet"))).toEqual([]);
    expect(errorsOf(vorbereiten("vorgebereitet"))).toContain(
      "verb.participle: no «ge» before the inseparable prefix «be»",
    );
  });

  test("verbs that only look prefixed keep their ge", () => {
    const plain = (lemma: string, participle: string) =>
      verb({ lemma }, { participle, present2sg: "x", present3sg: "x", preterite3sg: "x" });
    expect(errorsOf(plain("geben", "gegeben"))).toEqual([]);
    expect(errorsOf(plain("gehen", "gegangen"))).toEqual([]);
    expect(errorsOf(plain("erben", "geerbt"))).toEqual([]);
    expect(errorsOf(plain("beten", "gebetet"))).toEqual([]);
    expect(errorsOf(plain("bellen", "gebellt"))).toEqual([]);
    expect(errorsOf(plain("aufgeben", "aufgegeben"))).toEqual([]);
  });

  test("sense auxiliary is haben, sein or null", () => {
    expect(errorsOf(verb({ senses: [sense({ auxiliary: "sein" })] }))).toEqual([]);
    expect(errorsOf(verb({ senses: [sense({ auxiliary: "werden" as never })] }))).toContain(
      "senses[0].auxiliary: must be haben, sein or null",
    );
  });
});

describe("validateLexeme: adjective", () => {
  test("comparative and superlative both null or both filled", () => {
    expect(errorsOf(adjective("kränker", "am kränksten"))).toEqual([]);
    expect(errorsOf(adjective(null, null))).toEqual([]);
    expect(errorsOf(adjective("kränker", null))).toContain(
      "adjective: comparative and superlative are both null or both filled",
    );
    expect(errorsOf(adjective(null, "am kränksten"))).toContain(
      "adjective: comparative and superlative are both null or both filled",
    );
  });
});

describe("validateLexeme: senses", () => {
  test("1 to 3 translations", () => {
    expect(errorsOf(verb({ senses: [sense({ translations: [] })] }))).toContain(
      "senses[0].translations: 1 to 3 translations",
    );
    expect(errorsOf(verb({ senses: [sense({ translations: ["a", "b", "c", "d"] })] }))).toContain(
      "senses[0].translations: 1 to 3 translations",
    );
  });

  test("translations are lowercased and trimmed, not rejected for case", () => {
    const result = validateLexeme(verb({ senses: [sense({ translations: ["  Abandonar ", "DEJAR"] })] }), context);
    expect(result.ok && result.lexeme.senses[0]?.translations).toEqual(["abandonar", "dejar"]);
  });

  test("no alternatives packed in one translation", () => {
    for (const bad of ["abandonar o dejar", "abandonar/dejar", "abandonar, dejar", "dejar (algo)"]) {
      expect(errorsOf(verb({ senses: [sense({ translations: [bad] })] }))).toContain(
        `senses[0].translations: «${bad}» must be a single translation without «o», «/», «,» or parentheses`,
      );
    }
    expect(errorsOf(verb({ senses: [sense({ translations: ["ocupar", "tomar"] })] }))).toEqual([]);
  });

  test("reflexive is none, accusative or dative", () => {
    expect(errorsOf(verb({ senses: [sense({ reflexive: "genitive" as never })] }))).toContain(
      "senses[0].reflexive: must be none, accusative or dative",
    );
  });

  test("preposition must be seeded and have a case", () => {
    const withPrep = (word: string, kase: string) =>
      verb({ senses: [sense({ translations: ["confiar en"], reflexive: "accusative", preposition: { word, case: kase as never } })] });
    expect(errorsOf(withPrep("auf", "accusative"))).toEqual([]);
    expect(errorsOf(withPrep("Auf", "accusative"))).toEqual([]);
    expect(errorsOf(withPrep("darauf", "accusative"))).toContain("senses[0].preposition: «darauf» is not a known preposition");
    expect(errorsOf(withPrep("auf", "nominative"))).toContain(
      "senses[0].preposition.case: must be accusative, dative or genitive",
    );
  });

  test("note is at most 60 characters", () => {
    expect(errorsOf(verb({ senses: [sense({ note: "x".repeat(61) })] }))).toContain("senses[0].note: at most 60 characters");
  });
});

describe("mergeSenses (AC-ENRIQ-06)", () => {
  test("two senses with the same use and a common translation become one", () => {
    const merged = mergeSenses([
      sense({ translations: ["abandonar", "dejar"], exampleDe: "Er verlässt das Haus.", exampleEs: "Sale de casa." }),
      sense({ translations: ["Dejar", "salir de"] }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.translations).toEqual(["abandonar", "dejar", "salir de"]);
    expect(merged[0]?.exampleDe).toBe("Er verlässt das Haus.");
  });

  test("the merged sense keeps at most 3 translations and fills missing fields", () => {
    const merged = mergeSenses([
      sense({ translations: ["abandonar", "dejar"] }),
      sense({ translations: ["dejar", "salir de", "marcharse"], note: "un lugar", exampleDe: "Sie verlässt Berlin.", exampleEs: "Deja Berlín." }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.translations).toEqual(["abandonar", "dejar", "salir de"]);
    expect(merged[0]?.note).toBe("un lugar");
    expect(merged[0]?.exampleDe).toBe("Sie verlässt Berlin.");
  });

  test("different reflexive, preposition or no common translation stay apart", () => {
    const base = sense({ translations: ["abandonar"] });
    expect(mergeSenses([base, sense({ translations: ["abandonar"], reflexive: "accusative" })])).toHaveLength(2);
    expect(
      mergeSenses([
        sense({ translations: ["confiar en"], reflexive: "accusative", preposition: { word: "auf", case: "accusative" } }),
        sense({ translations: ["confiar en"], reflexive: "accusative", preposition: { word: "auf", case: "dative" } }),
      ]),
    ).toHaveLength(2);
    expect(mergeSenses([base, sense({ translations: ["dejar"] })])).toHaveLength(2);
  });

  test("merges transitively and keeps the order of first appearance", () => {
    const merged = mergeSenses([
      sense({ translations: ["poner"] }),
      sense({ translations: ["sentarse"], reflexive: "accusative" }),
      sense({ translations: ["colocar"] }),
      sense({ translations: ["poner", "colocar"] }),
    ]);
    expect(merged.map((s) => s.translations)).toEqual([["poner", "colocar"], ["sentarse"]]);
  });

  test("validateLexeme returns the merged senses", () => {
    const result = validateLexeme(
      verb({ senses: [sense({ translations: ["abandonar"] }), sense({ translations: ["Abandonar", "dejar"] })] }),
      context,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.lexeme.senses.map((s) => s.translations)).toEqual([["abandonar", "dejar"]]);
  });
});
