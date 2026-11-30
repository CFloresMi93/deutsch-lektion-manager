// Seed vocabulary for tests: real German words with Spanish meanings.
// Covers specs/pruebas.md "Datos": 6 nouns (all three genders, one without
// plural), 4 verbs (irregular, separable, fixed preposition, with `sein`),
// 3 prepositions (accusative, dative, two-way), 2 adjectives,
// 1 conjunction and 1 adverb.
import type { wordsService } from "../../src/services/words.service";

export type SeedWord = Extract<Parameters<typeof wordsService.insertRaw>[0], { word: string }>;

/** A noun with no plural form stores "-" (column is NOT NULL). */
export const NO_PLURAL = "-";

export const SEED_WORDS = [
  // Nouns
  { word: "Bahnhof", type: "noun", meanings: ["estación de tren"], data: { gender: "r", plural: "Bahnhöfe", isNDeclension: false } },
  { word: "Student", type: "noun", meanings: ["estudiante"], data: { gender: "r", plural: "Studenten", isNDeclension: true } },
  { word: "Straßenbahn", type: "noun", meanings: ["tranvía"], data: { gender: "e", plural: "Straßenbahnen", isNDeclension: false } },
  { word: "Milch", type: "noun", meanings: ["leche"], data: { gender: "e", plural: NO_PLURAL, isNDeclension: false } },
  { word: "Haus", type: "noun", meanings: ["casa"], data: { gender: "s", plural: "Häuser", isNDeclension: false } },
  { word: "Fenster", type: "noun", meanings: ["ventana"], data: { gender: "s", plural: "Fenster", isNDeclension: false } },

  // Verbs
  { word: "sprechen", type: "verb", meanings: ["hablar"], data: { verbType: "irregular", isSeparable: false, prefix: null, present3sg: "spricht", preterite3sg: "sprach", perfectParticiple: "gesprochen", auxiliary: "haben", reflexive: false } },
  { word: "anrufen", type: "verb", meanings: ["llamar por teléfono"], data: { verbType: "irregular", isSeparable: true, prefix: "an", present3sg: "ruft an", preterite3sg: "rief an", perfectParticiple: "angerufen", auxiliary: "haben", reflexive: false } },
  { word: "interessieren", type: "verb", meanings: ["interesar"], data: { verbType: "regular", isSeparable: false, prefix: null, present3sg: "interessiert", preterite3sg: "interessierte", perfectParticiple: "interessiert", auxiliary: "haben", reflexive: true } },
  { word: "fahren", type: "verb", meanings: ["ir (en vehículo)", "conducir"], data: { verbType: "irregular", isSeparable: false, prefix: null, present3sg: "fährt", preterite3sg: "fuhr", perfectParticiple: "gefahren", auxiliary: "sein", reflexive: false } },

  // Prepositions
  { word: "für", type: "preposition", meanings: ["para", "por"], data: { governedCase: "accusative" } },
  { word: "mit", type: "preposition", meanings: ["con"], data: { governedCase: "dative" } },
  { word: "in", type: "preposition", meanings: ["en"], data: { governedCase: "two-way" } },

  // Adjectives
  { word: "schnell", type: "adjective", meanings: ["rápido"], data: { comparative: "schneller", superlative: "schnellste", isIrregular: false } },
  { word: "gut", type: "adjective", meanings: ["bueno", "bien"], data: { comparative: "besser", superlative: "beste", isIrregular: true } },

  // Conjunction
  { word: "weil", type: "conjunction", meanings: ["porque"], data: { effectOnSyntax: "position_2" } },

  // Adverb (no category table)
  { word: "heute", type: "adverb", meanings: ["hoy"], data: null },
] as unknown as SeedWord[];

/** Fixed verb + preposition pairs (verb_prepositions rows). */
export const SEED_VERB_PREPOSITIONS = [
  { verb: "interessieren", preposition: "für", fixedCase: "accusative", meaning: "interesarse por" },
] as const;

/** Expected number of seeded words per `words.type`. */
export const SEED_COUNTS_BY_TYPE = {
  noun: 6,
  verb: 4,
  preposition: 3,
  adjective: 2,
  conjunction: 1,
  adverb: 1,
} as const;
