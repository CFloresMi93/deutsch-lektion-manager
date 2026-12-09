// Structured output of the sentences prompt (specs/frases.md "Trabajo sentences").
// Gemini's response schema has no discriminated unions, so a slot is one flat
// object with every field nullable; `toSlot` keeps only the fields of its kind and
// `validateSentence` then checks it against the strict Slot schema of the contract.
import { z } from "zod";
import { CASES, CLAUSES, DETERMINERS, NOMINAL_SLOT_KEYS, PERSONS, SLOT_NUMBERS, TENSES } from "../../contract/values";
import type { SentenceDraft, SentenceSlot } from "../validate/sentence";

export const SLOT_KEYS = ["S", "V", "R", "P", ...NOMINAL_SLOT_KEYS] as const;
export const SLOT_KINDS = ["subject", "verb", "reflexive", "preposition", "nominal"] as const satisfies readonly SentenceSlot["kind"][];

type SlotKind = (typeof SLOT_KINDS)[number];

const FlatSlotSchema = z.object({
  key: z.enum(SLOT_KEYS),
  kind: z.enum(SLOT_KINDS),
  senseId: z.string().nullable().describe("verb, preposition (the verb's senseId) and nominal slots"),
  person: z.enum(PERSONS).nullable().describe("subject and verb slots"),
  tense: z.enum(TENSES).nullable().describe("verb slot"),
  clause: z.enum(CLAUSES).nullable().describe("verb slot"),
  case: z.enum(CASES).nullable().describe("reflexive (accusative or dative) and nominal slots"),
  number: z.enum(SLOT_NUMBERS).nullable().describe("nominal slot"),
  determiner: z.enum(DETERMINERS).nullable().describe("nominal slot"),
  adjective: z.string().nullable().describe("nominal slot: lemma of its adjective or null"),
  preposition: z.string().nullable().describe("nominal slot: only for a contraction (zum -> zu)"),
  pronoun: z.boolean().nullable().describe("subject slot: true for a personal pronoun"),
  text: z.string(),
  text2: z.string().nullable().describe("verb slot: final part in a main clause, else null"),
});

export type FlatSlot = z.infer<typeof FlatSlotSchema>;

export const GeneratedSentenceSchema = z.object({
  senseId: z.string().describe("The requested sense this sentence is for"),
  senseIds: z.array(z.string()).describe("Requested sense plus every listed sense used in the sentence"),
  de: z.string(),
  es: z.string(),
  template: z.string(),
  accepted: z.array(z.string()).describe("1 to 4 German answers; the first one equals de"),
  slots: z.array(FlatSlotSchema),
});

export type GeneratedSentence = z.infer<typeof GeneratedSentenceSchema>;

export const SentencesOutputSchema = z.object({
  sentences: z.array(GeneratedSentenceSchema),
});

export type SentencesOutput = z.infer<typeof SentencesOutputSchema>;

/** Fields of each slot kind besides `key`, `kind` and `text` (specs/api-v2.md «Slot»). */
const SLOT_FIELDS: Readonly<Record<SlotKind, readonly (keyof FlatSlot)[]>> = {
  subject: ["person", "pronoun"],
  verb: ["senseId", "person", "tense", "clause", "text2"],
  reflexive: ["case"],
  preposition: ["senseId"],
  nominal: ["senseId", "case", "number", "determiner", "adjective", "preposition"],
};

/** The slot with only the fields of its kind (still unchecked: nulls where values are required fail later). */
export function toSlot(slot: FlatSlot): Record<string, unknown> {
  const fields = SLOT_FIELDS[slot.kind];
  return {
    key: slot.key,
    kind: slot.kind,
    ...Object.fromEntries(fields.map((field) => [field, slot[field]])),
    text: slot.text,
  };
}

/** A generated sentence as a draft for `validateSentence`. */
export function toSentenceDraft(sentence: GeneratedSentence): SentenceDraft {
  return {
    senseIds: [...new Set(sentence.senseIds)],
    de: sentence.de,
    es: sentence.es,
    template: sentence.template,
    accepted: sentence.accepted,
    slots: sentence.slots.map(toSlot),
  };
}
