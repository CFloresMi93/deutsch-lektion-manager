// Sentences prompt (specs/frases.md "Trabajo sentences"): one call for up to
// SENTENCES_BATCH senses, asking for the sentences each one still lacks, with
// template and slots as specs/api-v2.md «Sentence» defines them.
import type { GenerateRequest } from "../client";
import type { Pos } from "../validate/lexeme";
import { MAX_ACCEPTED, MAX_SENTENCE_WORDS, MIN_SENTENCE_WORDS } from "../validate/sentence";

/** One sense to write sentences for, as the prompt shows it. */
export interface SentencePromptSense {
  senseId: string;
  lemma: string;
  pos: Pos;
  translations: readonly string[];
  note: string | null;
  reflexive: "none" | "accusative" | "dative";
  preposition: { word: string; case: string } | null;
  /** Grammar object of the lexeme (verb, noun or adjective forms), or null. */
  grammar: Record<string, unknown> | null;
  /** Sentences still missing for this sense. */
  count: number;
}

export interface SentencesPromptInput {
  senses: readonly SentencePromptSense[];
}

const ROLE = "You are a German teacher writing example sentences for Spanish-speaking learners.";

const TASK = `TASK
For every listed sense, write exactly "count" sentences that use THAT sense (the meaning given by its Spanish translations). Return them all in "sentences", each with "senseId" = the sense it was written for.

SENTENCES
- Natural, everyday German sentences of ${MIN_SENTENCE_WORDS} to ${MAX_SENTENCE_WORDS} words, with a natural Spanish translation in "es".
- Vary person, tense (present, Perfekt, Präteritum of sein/haben/modal verbs, future) and sentence type (statement, question, subordinate clause) between the sentences of the same sense.
- "senseIds": the sense the sentence is for plus every other listed sense the sentence uses. Never invent ids: use only the senseIds of the list.
- "accepted": 1 to ${MAX_ACCEPTED} correct German translations of "es"; the first one is exactly "de", the others correct word-order variants or common synonyms, all different.

TEMPLATE AND SLOTS
- "template" is "de" with markers {S}, {V}, {V2}, {R}, {P}, {N1}, {N2}, {N3}; every marker has one slot with the same "key" and every slot one marker. Filling the template (each marker by its slot "text", {V2} by the verb's "text2" or nothing, spaces joined, no space before . , ! ?, first letter uppercase) must give exactly "de".
- Verbs of the list: slot "V" (kind "verb", its senseId, person, tense, clause). It is the conjugated verb of its clause (never an infinitive after a modal). In a main clause "text" is the conjugated part and "text2" the part at the end (separable prefix, participle or infinitive, or null), and the template ALWAYS has {V2} where the verb ends, even when text2 is null. In a subordinate clause the whole verb goes in "text" at the end, "text2" is null and there is no {V2}. Only one verb slot per sentence.
- A reflexive verb sense has its reflexive pronoun as slot "R" (kind "reflexive", case accusative or dative). A verb sense with a preposition has it as slot "P" (kind "preposition", senseId = the verb's senseId).
- Nouns of the list: inside a noun phrase slot "N1", "N2" or "N3" (kind "nominal", its senseId, case, number, determiner der|ein|kein|mein|dein|sein|ihr|unser|euer|none, adjective lemma or null). A contraction (zum, im, am...) goes inside the slot text with "preposition" = the preposition (zu, in, an...); otherwise the preposition stays in the template and "preposition" is null.
- Subject: slot "S" (kind "subject") when it is a personal pronoun ("pronoun": true); a noun phrase subject that is not a listed noun may also be "S" with "pronoun": false.
- Adjectives, adverbs, expressions, other words and words not in the list are plain text of the template (no slot). The word of such a requested sense must appear in "de" (its lemma or an inflected form).
- Fill only the slot fields of its kind; set every other field to null.`;

export const SENTENCES_SYSTEM_INSTRUCTION = [ROLE, TASK].join("\n\n");

export function buildSentencesRequest({ senses }: SentencesPromptInput): GenerateRequest {
  const listed = senses.map((sense) => JSON.stringify(sense)).join("\n");
  return {
    contents: `Senses (one JSON per line):\n${listed}`,
    config: { systemInstruction: SENTENCES_SYSTEM_INSTRUCTION, temperature: 0.7 },
  };
}
