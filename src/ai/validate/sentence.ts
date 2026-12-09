/**
 * Deterministic validation of a generated sentence before saving (specs/frases.md).
 * Pure functions: the sentences job and the rotation use them; anything that fails
 * is discarded without retry. Rules are data: each one returns its errors.
 */
import type { z } from "zod";
import { sentenceSlotSchema } from "../../contract/schemas";
import { normalizeText } from "../../lib/text";
import type { Pos } from "./lexeme";

export type SentenceSlot = z.infer<typeof sentenceSlotSchema>;

/** A sentence as produced by the AI (slots not yet checked). */
export interface SentenceDraft {
  senseIds: string[];
  de: string;
  es: string;
  template: string;
  accepted: string[];
  slots: unknown[];
}

/** A sentence whose slots passed the schema (enums, keys, kinds). */
export interface ValidSentence extends Omit<SentenceDraft, "slots"> {
  slots: SentenceSlot[];
}

/** The sense the sentence was asked for. */
export interface RequestedSense {
  senseId: string;
  pos: Pos;
  lemma: string;
  /** Other forms of the lemma that count as "appearing" in `de` (plural, conjugations...). */
  forms: readonly string[];
}

export type SentenceValidation = { ok: true; sentence: ValidSentence } | { ok: false; errors: string[] };

export const MIN_SENTENCE_WORDS = 5;
export const MAX_SENTENCE_WORDS = 14;
export const MAX_ACCEPTED = 4;

const SECOND_VERB_PART = "V2";
const MARKER = /\{([A-Za-z0-9]+)\}/g;
const SPACE_BEFORE_PUNCTUATION = /\s+([.,!?])/g;
/** Parts of speech whose requested sense must have its own slot. */
const SLOT_KIND_BY_POS: Partial<Record<Pos, SentenceSlot["kind"]>> = { verb: "verb", noun: "nominal" };

/** The answer checker's equality: case, inner spaces and final punctuation ignored. */
export function sameAnswer(a: string, b: string): boolean {
  return normalizeText(a) === normalizeText(b);
}

/**
 * Fill a template (specs/api-v2.md): each marker by its slot's `text`, `{V2}` by the
 * verb's `text2` (empty if null), repeated spaces joined, no space before . , ! ?,
 * first letter uppercase. Unknown markers are left as they are.
 */
export function fillTemplate(template: string, slots: readonly SentenceSlot[]): string {
  const textByMarker = new Map<string, string>(slots.map((slot) => [slot.key, slot.text]));
  const verb = slots.find((slot) => slot.kind === "verb");
  if (verb) textByMarker.set(SECOND_VERB_PART, verb.text2 ?? "");
  const filled = template
    .replace(MARKER, (marker, key: string) => textByMarker.get(key) ?? marker)
    .replace(/\s+/gu, " ")
    .trim()
    .replace(SPACE_BEFORE_PUNCTUATION, "$1");
  return filled.charAt(0).toUpperCase() + filled.slice(1);
}

const markersOf = (template: string): string[] => [...template.matchAll(MARKER)].map((match) => match[1]!);

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** True when the words of `phrase` appear consecutively in `text` (case-insensitive). */
function containsWords(text: string, phrase: string): boolean {
  const haystack = wordsOf(text);
  const needle = wordsOf(phrase);
  if (needle.length === 0) return false;
  return haystack.some((_, start) => needle.every((word, i) => haystack[start + i] === word));
}

const countOf = (values: readonly string[], value: string): number => values.filter((v) => v === value).length;

type Rule = (sentence: ValidSentence, requested: RequestedSense) => string[];

const RULES: Rule[] = [
  // every marker exactly once, every slot with its marker, no unknown markers
  (sentence) => {
    const markers = markersOf(sentence.template);
    const keys = sentence.slots.map((slot) => slot.key);
    const hasVerb = keys.includes("V");
    const errors: string[] = [];
    for (const key of new Set(keys)) {
      if (countOf(keys, key) > 1) errors.push(`slot ${key} appears more than once`);
      if (countOf(markers, key) !== 1) errors.push(`marker {${key}} must appear exactly once`);
    }
    for (const marker of new Set(markers)) {
      if (marker === SECOND_VERB_PART) {
        if (!hasVerb) errors.push("{V2} without a verb slot");
        else if (countOf(markers, marker) > 1) errors.push("marker {V2} appears more than once");
      } else if (!keys.includes(marker as SentenceSlot["key"])) {
        errors.push(`marker {${marker}} has no slot`);
      }
    }
    return errors;
  },
  // {V2} in a main clause, never in a subordinate one (where text2 is null)
  (sentence) => {
    const verb = sentence.slots.find((slot) => slot.kind === "verb");
    if (!verb) return [];
    const hasSecondPart = markersOf(sentence.template).includes(SECOND_VERB_PART);
    if (verb.clause === "main" && !hasSecondPart) return ["main clause verb without {V2}"];
    if (verb.clause === "subordinate" && hasSecondPart) return ["subordinate clause verb with {V2}"];
    if (verb.clause === "subordinate" && verb.text2 !== null) return ["subordinate clause verb with text2"];
    return [];
  },
  // the preposition and the reflexive belong to the verb's slot
  (sentence) => {
    const verb = sentence.slots.find((slot) => slot.kind === "verb");
    const errors: string[] = [];
    for (const slot of sentence.slots) {
      if (slot.kind === "preposition" && slot.senseId !== verb?.senseId) {
        errors.push("preposition slot not tied to the verb's sense");
      }
      if (slot.kind === "reflexive" && !verb) errors.push("reflexive slot without a verb slot");
    }
    return errors;
  },
  (sentence) => {
    const filled = fillTemplate(sentence.template, sentence.slots);
    return filled === sentence.de ? [] : [`filled template "${filled}" differs from de`];
  },
  (sentence) => {
    const { accepted, de } = sentence;
    const errors: string[] = [];
    if (accepted.length < 1 || accepted.length > MAX_ACCEPTED) errors.push(`accepted must have 1 to ${MAX_ACCEPTED} entries`);
    if (accepted[0] !== de) errors.push("accepted[0] must equal de");
    if (accepted.some((answer, i) => accepted.findIndex((other) => sameAnswer(answer, other)) !== i)) {
      errors.push("accepted has repeated answers");
    }
    if (accepted.some((answer) => normalizeText(answer) === "")) errors.push("accepted has an empty answer");
    return errors;
  },
  (sentence, requested) => {
    const slotSenses = sentence.slots.flatMap((slot) => ("senseId" in slot ? [slot.senseId] : []));
    return [requested.senseId, ...slotSenses]
      .filter((id) => !sentence.senseIds.includes(id))
      .map((id) => `senseIds misses ${id}`);
  },
  (sentence, requested) => {
    const kind = SLOT_KIND_BY_POS[requested.pos];
    if (kind) {
      const found = sentence.slots.some((slot) => slot.kind === kind && "senseId" in slot && slot.senseId === requested.senseId);
      return found ? [] : [`requested ${requested.pos} has no ${kind} slot`];
    }
    const found = [requested.lemma, ...requested.forms].some((form) => containsWords(sentence.de, form));
    return found ? [] : [`requested word "${requested.lemma}" does not appear in de`];
  },
  (sentence) => {
    const words = sentence.de.trim().split(/\s+/u).filter(Boolean).length;
    return words >= MIN_SENTENCE_WORDS && words <= MAX_SENTENCE_WORDS
      ? []
      : [`de has ${words} words (${MIN_SENTENCE_WORDS}-${MAX_SENTENCE_WORDS})`];
  },
  (sentence) => (sentence.es.trim() === "" ? ["es is empty"] : []),
];

/** Validate a generated sentence for the requested sense; slots must also pass the schema (enums). */
export function validateSentence(draft: SentenceDraft, requested: RequestedSense): SentenceValidation {
  const slots: SentenceSlot[] = [];
  const slotErrors: string[] = [];
  draft.slots.forEach((raw, i) => {
    const parsed = sentenceSlotSchema.safeParse(raw);
    if (parsed.success) slots.push(parsed.data);
    else slotErrors.push(`slot ${i} is invalid: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`);
  });
  if (slotErrors.length > 0) return { ok: false, errors: slotErrors };

  const sentence: ValidSentence = { ...draft, slots };
  const errors = RULES.flatMap((rule) => rule(sentence, requested));
  return errors.length === 0 ? { ok: true, sentence } : { ok: false, errors };
}
