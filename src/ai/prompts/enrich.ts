// Enrichment prompt (specs/enriquecimiento.md "Prompt nuevo"): English to save tokens,
// examples in German and Spanish. The trap examples are data, rendered into the prompt
// and mirrored by the trap cases of evals/enrich.json.
import type { GenerateRequest } from "../client";
import { ENRICH_RESPONSE_SCHEMA, MAX_SENSES, type EnrichEntry } from "../schemas/enrich";
import type { LexemeDraft } from "../validate/lexeme";

export interface TrapExample {
  input: string;
  output: string;
}

/** Inputs where the model tends to mix senses or invent meanings, with the expected summary. */
export const ENRICH_TRAP_EXAMPLES: readonly TrapExample[] = [
  {
    input: "verlassen",
    output: "verb verlassen: (1) abandonar, dejar | (2) reflexive accusative + auf accusative (sich verlassen auf): confiar en",
  },
  {
    input: "ärgern",
    output: "verb ärgern: (1) enfadar, molestar | (2) reflexive accusative + über accusative (sich ärgern über): enfadarse por",
  },
  {
    input: "erinnern",
    output: "verb erinnern: (1) an accusative (jemanden an etwas erinnern): recordar | (2) reflexive accusative + an accusative (sich erinnern an): acordarse de",
  },
  {
    input: "setzen",
    output: "verb setzen: (1) poner, colocar | (2) reflexive accusative (sich setzen): sentarse",
  },
  {
    input: "fahren",
    output: "verb fahren, auxiliary sein: (1) ir, viajar (note: en vehículo) | (2) conducir, sense auxiliary haben",
  },
  {
    input: "Bank",
    output: "two noun lexemes: die Bank, plural Bänke: banco (note: asiento) | die Bank, plural Banken: banco (note: entidad financiera)",
  },
  {
    input: "übersetzen",
    output: "two verb lexemes: übersetzen, inseparable (übersetzt, übersetzt, haben): traducir | übersetzen, separablePrefix über (setzt über, übergesetzt, sein): cruzar (note: en barca)",
  },
  {
    input: "bekommen",
    output: "verb bekommen: (1) recibir, conseguir; it never means convertirse (false friend of become)",
  },
];

const renderExamples = (examples: readonly TrapExample[]): string =>
  examples.map(({ input, output }) => `- "${input}" -> ${output}`).join("\n");

/** Who the model is; shared by every prompt that writes dictionary entries. */
export const LEXICOGRAPHER_ROLE = `ROLE
You are a German lexicographer writing a learner dictionary for Spanish speakers. Your answer is validated by code and saved for every user, so exactness matters more than length.`;

const ENRICH_INPUT = `INPUT
- The input may be German or Spanish. Always evaluate both readings.
- German reading: the German word, resolved to its lemma if it is an inflected form (ging -> gehen) or has an obvious typo.
- Spanish reading: the German words that translate it (perro -> Hund).
- Never invent German words. If no real German word exists, return "entries": [].
- An optional context sentence only helps to fix typos and to order the senses; never drop a reading because of it.`;

/**
 * How to describe lexemes, senses and grammar (entries, senses, grammar, trap
 * examples): shared with the collection prompt so both write the same entries.
 */
export const LEXEME_RULES = `ENTRIES
- One entry per lexeme. Describe only open classes in full: noun, verb, adjective, adverb, expression (fixed multi-word expressions) and other (interjections, numerals).
- If a reading leads to a closed-class word (an article, pronoun, preposition or conjunction), return only its lemma and pos, with null grammar and "senses": []; it is already in the dictionary.
- Never return a bare verb particle as an entry.
- Nouns with different plurals are different lexemes (die Bank: Bänke / Banken). Verbs that are separable in one meaning and inseparable in another are different lexemes (übersetzen).
- Fill only the grammar object of the entry's pos (noun, verb or adjective); every other one is null.

SENSES
- Each use with a different meaning is a different sense. If the reflexive use or the use with a preposition changes the meaning, it is another sense, with its own "reflexive" (accusative or dative) and its own "preposition" (the preposition and its fixed case, never two-way).
- Up to ${MAX_SENSES} senses per lexeme, from most to least frequent.
- Each sense: 1 to 3 Spanish translations, lowercase, with accents, one translation or fixed phrase per item; never use "o", "/", commas or parentheses inside a translation. Translate the real German meaning: no false friends.
- Each sense: one natural German example sentence (exampleDe) and its Spanish translation (exampleEs).
- "note": a very short Spanish clarification when two senses share a translation, otherwise null.
- Sense "auxiliary": only when that sense takes another perfect auxiliary than the verb (fahren: ist gefahren, but hat das Auto gefahren); otherwise null.

GRAMMAR
- Noun: lemma capitalized; gender r (der), e (die) or s (das); plural and genitiveSingular without article; number both, singular or plural; nDeclension true only for weak masculine nouns (Mensch, Student).
- Verb: present2sg, present3sg and preterite3sg without pronoun. Separable verbs: separablePrefix set, the finite forms end with the separable prefix after a space (steht auf, stand auf) and the participle starts with it (aufgestanden). Verbs starting with an inseparable prefix (be, emp, ent, er, ge, miss, ver, zer) take no "ge" in the participle (verlassen, bekommen). auxiliary haben or sein. verbClass weak, strong, mixed, modal or irregular.
- Adjective: comparative and superlative both filled (schneller, schnellste) or both null for non-gradable adjectives.

TRAP EXAMPLES (input -> summarized output)
${renderExamples(ENRICH_TRAP_EXAMPLES)}`;

const ENRICH_ANALYSIS = `Before the entries, write "analysis": at most 60 words on both readings, the lexemes found and the distinct uses of each one.`;

export const ENRICH_SYSTEM_INSTRUCTION = [LEXICOGRAPHER_ROLE, ENRICH_INPUT, LEXEME_RULES, ENRICH_ANALYSIS].join("\n\n");

const BASE_CONFIG = {
  systemInstruction: ENRICH_SYSTEM_INSTRUCTION,
  responseMimeType: "application/json",
  responseSchema: ENRICH_RESPONSE_SCHEMA,
  temperature: 0.1,
} as const;

/** Request for one input word or phrase. */
export function buildEnrichRequest(input: string, context: string | null = null): GenerateRequest {
  const lines = [`Input: ${JSON.stringify(input.trim())}`];
  if (context?.trim()) lines.push(`Context: ${JSON.stringify(context.trim())}`);
  return { contents: lines.join("\n"), config: { ...BASE_CONFIG } };
}

/** Retry of one entry that failed validation: the model gets the entry and its errors. */
export function buildEnrichRetryRequest(input: string, entry: EnrichEntry, errors: readonly string[]): GenerateRequest {
  return {
    contents: [
      `Input: ${JSON.stringify(input.trim())}`,
      `Your entry for "${entry.lemma}" (${entry.pos}) failed validation:`,
      ...errors.map((error) => `- ${error}`),
      `Entry: ${JSON.stringify(entry)}`,
      `Return only this lexeme, corrected, as the single item of "entries".`,
    ].join("\n"),
    config: { ...BASE_CONFIG },
  };
}

/**
 * Per-user correction with AI (specs/correcciones.md): the enrichment prompt
 * for one lexeme, with the version the user sees and the user's comment.
 */
export function buildOverrideAiRequest(current: LexemeDraft, comment: string | null): GenerateRequest {
  const lines = [
    `Input: ${JSON.stringify(current.lemma)}`,
    `A learner thinks this ${current.pos} entry of the dictionary is wrong or incomplete. Current entry: ${JSON.stringify(current)}`,
  ];
  if (comment?.trim()) lines.push(`Learner's comment: ${JSON.stringify(comment.trim())}`);
  lines.push(
    `Return only this lexeme (same lemma and pos), corrected, as the single item of "entries": keep what is right, fix what is wrong and add the missing sense the learner describes, if it really exists.`,
  );
  return { contents: lines.join("\n"), config: { ...BASE_CONFIG } };
}
