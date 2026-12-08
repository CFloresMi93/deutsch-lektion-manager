// v2 test vocabulary (specs/modelo-datos.md "Datos"): lexemes with their grammar
// and senses, from specs/ejemplos-api/. Each sense has a `key` so tests can find
// its id. Prepositions come first: senses that govern one point to them by lemma.
// T028 extends this list and saves it through the lexeme service.
import type {
  AdjectiveDraft,
  Auxiliary,
  GovernedCase,
  NounDraft,
  Pos,
  PrepositionCase,
  Reflexive,
  VerbDraft,
  WordOrder,
} from "../../src/ai/validate/lexeme";

export interface SeedSense {
  key: string;
  translations: string[];
  note?: string | null;
  reflexive?: Reflexive;
  preposition?: { lemma: string; case: PrepositionCase } | null;
  auxiliary?: Auxiliary | null;
  exampleDe?: string | null;
  exampleEs?: string | null;
}

export interface SeedLexeme {
  lemma: string;
  pos: Pos;
  noun?: NounDraft;
  verb?: VerbDraft;
  adjective?: AdjectiveDraft;
  preposition?: { governedCase: GovernedCase; contractions: Record<string, string> };
  conjunction?: { wordOrder: WordOrder };
  senses: SeedSense[];
}

export const SEED_LEXEMES: SeedLexeme[] = [
  { lemma: "mit", pos: "preposition", preposition: { governedCase: "dative", contractions: {} },
    senses: [{ key: "mit", translations: ["con"], exampleDe: "Ich fahre mit dem Bus.", exampleEs: "Voy en autobús." }] },
  { lemma: "zu", pos: "preposition", preposition: { governedCase: "dative", contractions: { dem: "zum", der: "zur" } },
    senses: [{ key: "zu", translations: ["a", "hacia"], exampleDe: "Ich gehe zum Arzt.", exampleEs: "Voy al médico." }] },
  { lemma: "auf", pos: "preposition", preposition: { governedCase: "two-way", contractions: { das: "aufs" } },
    senses: [{ key: "auf", translations: ["sobre", "en"] }] },
  { lemma: "Arzt", pos: "noun",
    noun: { gender: "r", plural: "Ärzte", genitiveSingular: "Arztes", number: "both", nDeclension: false },
    senses: [{ key: "Arzt", translations: ["médico", "doctor"], exampleDe: "Der Arzt untersucht das Kind.", exampleEs: "El médico examina al niño." }] },
  { lemma: "Bank", pos: "noun",
    noun: { gender: "e", plural: "Bänke", genitiveSingular: "Bank", number: "both", nDeclension: false },
    senses: [{ key: "Bank.banco", translations: ["banco"], note: "asiento" }] },
  { lemma: "Bank", pos: "noun",
    noun: { gender: "e", plural: "Banken", genitiveSingular: "Bank", number: "both", nDeclension: false },
    senses: [{ key: "Bank.entidad", translations: ["banco"], note: "entidad financiera" }] },
  { lemma: "Leute", pos: "noun",
    noun: { gender: null, plural: "Leute", genitiveSingular: null, number: "plural", nDeclension: false },
    senses: [{ key: "Leute", translations: ["gente"] }] },
  { lemma: "fahren", pos: "verb",
    verb: { present2sg: "fährst", present3sg: "fährt", preterite3sg: "fuhr", participle: "gefahren", auxiliary: "sein", separablePrefix: null, verbClass: "strong" },
    senses: [
      { key: "fahren.ir", translations: ["ir"], note: "en vehículo" },
      { key: "fahren.conducir", translations: ["conducir"], auxiliary: "haben" },
    ] },
  { lemma: "anrufen", pos: "verb",
    verb: { present2sg: "rufst an", present3sg: "ruft an", preterite3sg: "rief an", participle: "angerufen", auxiliary: "haben", separablePrefix: "an", verbClass: "strong" },
    senses: [{ key: "anrufen", translations: ["llamar por teléfono", "telefonear"] }] },
  { lemma: "warten", pos: "verb",
    verb: { present2sg: "wartest", present3sg: "wartet", preterite3sg: "wartete", participle: "gewartet", auxiliary: "haben", separablePrefix: null, verbClass: "weak" },
    senses: [{ key: "warten", translations: ["esperar"], preposition: { lemma: "auf", case: "accusative" } }] },
  { lemma: "krank", pos: "adjective", adjective: { comparative: "kränker", superlative: "kränkste", declinable: true },
    senses: [{ key: "krank", translations: ["enfermo"] }] },
  { lemma: "weil", pos: "conjunction", conjunction: { wordOrder: "subordinating" },
    senses: [{ key: "weil", translations: ["porque"] }] },
  { lemma: "heute", pos: "adverb", senses: [{ key: "heute", translations: ["hoy"] }] },
];
