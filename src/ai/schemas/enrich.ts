// Structured output of the enrichment prompt (specs/enriquecimiento.md).
// The schema is structural only (types and enums): the lexicographic rules live in
// src/ai/validate/lexeme.ts so one broken entry can be retried or dropped alone
// instead of rejecting the whole answer. An entry has the shape of a LexemeDraft.
import { z } from "zod";
import {
  AUXILIARIES,
  GENDERS,
  NOUN_NUMBERS,
  PREPOSITION_CASES,
  REFLEXIVES,
  VERB_CLASSES,
  type LexemeDraft,
  type Pos,
} from "../validate/lexeme";
import { toGeminiSchema } from "./gemini";

/** Open classes: the AI describes them in full. */
export const OPEN_POS = ["noun", "verb", "adjective", "adverb", "expression", "other"] as const;
/** Closed classes: the AI returns only lemma and pos; the backend links the seeded lexeme. */
export const CLOSED_POS = ["article", "pronoun", "preposition", "conjunction"] as const;
export const ENRICH_POS = [...OPEN_POS, ...CLOSED_POS] as const satisfies readonly Pos[];
export const MAX_SENSES = 4;

const NounSchema = z.object({
  gender: z.enum(GENDERS).nullable().describe("r (der), e (die), s (das); null only for plural-only nouns"),
  plural: z.string().nullable().describe("Plural without article; null for singular-only nouns"),
  genitiveSingular: z.string().nullable().describe("Genitive singular without article"),
  number: z.enum(NOUN_NUMBERS),
  nDeclension: z.boolean(),
});

const VerbSchema = z.object({
  present2sg: z.string().describe("du form without pronoun"),
  present3sg: z.string().describe("er form without pronoun"),
  preterite3sg: z.string().describe("er form without pronoun"),
  participle: z.string(),
  auxiliary: z.enum(AUXILIARIES).describe("Perfect auxiliary of the most frequent sense"),
  separablePrefix: z.string().nullable(),
  verbClass: z.enum(VERB_CLASSES),
});

const AdjectiveSchema = z.object({
  comparative: z.string().nullable(),
  superlative: z.string().nullable().describe("Attributive base form without am (schnellste)"),
  declinable: z.boolean(),
});

const SenseSchema = z.object({
  translations: z.array(z.string()).describe("1-3 Spanish translations, lowercase, one per item"),
  note: z.string().nullable().describe("Short Spanish usage note or null"),
  reflexive: z.enum(REFLEXIVES),
  preposition: z
    .object({
      word: z.string().describe("Governed preposition, lowercase"),
      case: z.enum(PREPOSITION_CASES).describe("Fixed case of this construction"),
    })
    .nullable(),
  auxiliary: z.enum(AUXILIARIES).nullable().describe("Only when this sense uses another auxiliary than the verb"),
  exampleDe: z.string().nullable(),
  exampleEs: z.string().nullable(),
});

export const EnrichEntrySchema = z.object({
  lemma: z.string(),
  pos: z.enum(ENRICH_POS),
  noun: NounSchema.nullable(),
  verb: VerbSchema.nullable(),
  adjective: AdjectiveSchema.nullable(),
  senses: z.array(SenseSchema).describe("Most to least frequent; empty for closed classes"),
});

export const EnrichOutputSchema = z.object({
  analysis: z.string().describe("Short reasoning (max 60 words) written before the entries"),
  entries: z.array(EnrichEntrySchema).describe("One entry per lexeme; empty if no real German word exists"),
});

export type EnrichEntry = z.infer<typeof EnrichEntrySchema>;
export type EnrichOutput = z.infer<typeof EnrichOutputSchema>;

/** Gemini `responseSchema` with the property order fixed (analysis first). */
export const ENRICH_RESPONSE_SCHEMA = toGeminiSchema(EnrichOutputSchema);

export const isClosedClassEntry = (entry: EnrichEntry): boolean =>
  (CLOSED_POS as readonly string[]).includes(entry.pos);

/** An open-class entry is already a lexeme draft; the type check keeps both shapes aligned. */
export const toLexemeDraft = (entry: EnrichEntry): LexemeDraft => entry;

/** Parses the raw model text; throws on invalid JSON or a structurally wrong answer. */
export function parseEnrichOutput(text: string): EnrichOutput {
  return EnrichOutputSchema.parse(JSON.parse(text));
}
