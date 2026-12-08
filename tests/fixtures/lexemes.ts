// v2 test vocabulary (specs/modelo-datos.md "Datos", specs/pruebas.md "Datos"): the
// lexemes and senses of specs/ejemplos-api/ plus the minimum set of the test spec,
// saved through the lexeme service by tests/support/seed.ts. Each sense has a `key`
// so tests can find its id. Prepositions come first: senses that govern one point to
// them by lemma.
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
  { lemma: "für", pos: "preposition", preposition: { governedCase: "accusative", contractions: { das: "fürs" } },
    senses: [{ key: "für", translations: ["para", "por"] }] },
  { lemma: "Arzt", pos: "noun",
    noun: { gender: "r", plural: "Ärzte", genitiveSingular: "Arztes", number: "both", nDeclension: false },
    senses: [{ key: "Arzt", translations: ["médico", "doctor"], exampleDe: "Der Arzt untersucht das Kind.", exampleEs: "El médico examina al niño." }] },
  { lemma: "Bank", pos: "noun",
    noun: { gender: "e", plural: "Bänke", genitiveSingular: "Bank", number: "both", nDeclension: false },
    senses: [{ key: "Bank.banco", translations: ["banco"], note: "asiento", exampleDe: "Wir sitzen auf einer Bank im Park.", exampleEs: "Nos sentamos en un banco del parque." }] },
  { lemma: "Bank", pos: "noun",
    noun: { gender: "e", plural: "Banken", genitiveSingular: "Bank", number: "both", nDeclension: false },
    senses: [{ key: "Bank.entidad", translations: ["banco"], note: "entidad financiera", exampleDe: "Die Bank öffnet um neun Uhr.", exampleEs: "El banco abre a las nueve." }] },
  { lemma: "Leute", pos: "noun",
    noun: { gender: null, plural: "Leute", genitiveSingular: null, number: "plural", nDeclension: false },
    senses: [{ key: "Leute", translations: ["gente"] }] },
  { lemma: "Bus", pos: "noun",
    noun: { gender: "r", plural: "Busse", genitiveSingular: "Busses", number: "both", nDeclension: false },
    senses: [{ key: "Bus", translations: ["autobús"], exampleDe: "Der Bus kommt gleich.", exampleEs: "El autobús llega enseguida." }] },
  { lemma: "Zug", pos: "noun",
    noun: { gender: "r", plural: "Züge", genitiveSingular: "Zuges", number: "both", nDeclension: false },
    senses: [{ key: "Zug", translations: ["tren"], exampleDe: "Der Zug hat Verspätung.", exampleEs: "El tren llega con retraso." }] },
  { lemma: "Haus", pos: "noun",
    noun: { gender: "s", plural: "Häuser", genitiveSingular: "Hauses", number: "both", nDeclension: false },
    senses: [{ key: "Haus", translations: ["casa"] }] },
  { lemma: "Milch", pos: "noun",
    noun: { gender: "e", plural: null, genitiveSingular: "Milch", number: "singular", nDeclension: false },
    senses: [{ key: "Milch", translations: ["leche"] }] },
  // Lemmas containing «bahn» (AC-PRUEBAS-05)
  { lemma: "Bahn", pos: "noun",
    noun: { gender: "e", plural: "Bahnen", genitiveSingular: "Bahn", number: "both", nDeclension: false },
    senses: [{ key: "Bahn", translations: ["ferrocarril", "tren"] }] },
  { lemma: "Bahnhof", pos: "noun",
    noun: { gender: "r", plural: "Bahnhöfe", genitiveSingular: "Bahnhofs", number: "both", nDeclension: false },
    senses: [{ key: "Bahnhof", translations: ["estación"], exampleDe: "Der Bahnhof ist in der Nähe.", exampleEs: "La estación está cerca." }] },
  { lemma: "Autobahn", pos: "noun",
    noun: { gender: "e", plural: "Autobahnen", genitiveSingular: "Autobahn", number: "both", nDeclension: false },
    senses: [{ key: "Autobahn", translations: ["autopista"] }] },
  { lemma: "fahren", pos: "verb",
    verb: { present2sg: "fährst", present3sg: "fährt", preterite3sg: "fuhr", participle: "gefahren", auxiliary: "sein", separablePrefix: null, verbClass: "strong" },
    senses: [
      { key: "fahren.ir", translations: ["ir", "viajar"], note: "en vehículo", exampleDe: "Wir fahren morgen nach Hamburg.", exampleEs: "Mañana vamos a Hamburgo." },
      { key: "fahren.conducir", translations: ["conducir"], auxiliary: "haben", exampleDe: "Sie hat das Auto ihres Vaters gefahren.", exampleEs: "Ha conducido el coche de su padre." },
    ] },
  { lemma: "anrufen", pos: "verb",
    verb: { present2sg: "rufst an", present3sg: "ruft an", preterite3sg: "rief an", participle: "angerufen", auxiliary: "haben", separablePrefix: "an", verbClass: "strong" },
    senses: [{ key: "anrufen", translations: ["llamar por teléfono", "telefonear"] }] },
  { lemma: "warten", pos: "verb",
    verb: { present2sg: "wartest", present3sg: "wartet", preterite3sg: "wartete", participle: "gewartet", auxiliary: "haben", separablePrefix: null, verbClass: "weak" },
    senses: [{ key: "warten", translations: ["esperar a"], preposition: { lemma: "auf", case: "accusative" }, exampleDe: "Wir warten auf den Zug.", exampleEs: "Esperamos el tren." }] },
  { lemma: "verlassen", pos: "verb",
    verb: { present2sg: "verlässt", present3sg: "verlässt", preterite3sg: "verließ", participle: "verlassen", auxiliary: "haben", separablePrefix: null, verbClass: "strong" },
    senses: [
      { key: "verlassen.abandonar", translations: ["abandonar", "dejar"], exampleDe: "Er verlässt jeden Morgen um acht das Haus.", exampleEs: "Sale de casa cada mañana a las ocho." },
      { key: "verlassen.confiar", translations: ["confiar en"], reflexive: "accusative", preposition: { lemma: "auf", case: "accusative" }, exampleDe: "Ich verlasse mich auf dich.", exampleEs: "Confío en ti." },
    ] },
  { lemma: "sein", pos: "verb",
    verb: { present2sg: "bist", present3sg: "ist", preterite3sg: "war", participle: "gewesen", auxiliary: "sein", separablePrefix: null, verbClass: "irregular" },
    senses: [{ key: "sein", translations: ["ser", "estar"] }] },
  { lemma: "krank", pos: "adjective", adjective: { comparative: "kränker", superlative: "kränkste", declinable: true },
    senses: [{ key: "krank", translations: ["enfermo"] }] },
  { lemma: "schnell", pos: "adjective", adjective: { comparative: "schneller", superlative: "schnellste", declinable: true },
    senses: [{ key: "schnell", translations: ["rápido"] }] },
  { lemma: "weil", pos: "conjunction", conjunction: { wordOrder: "subordinating" },
    senses: [{ key: "weil", translations: ["porque"] }] },
  { lemma: "heute", pos: "adverb", senses: [{ key: "heute", translations: ["hoy"] }] },
];
