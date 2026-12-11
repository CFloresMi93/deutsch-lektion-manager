// Collection prompt (specs/colecciones-ia.md): one call that returns a title, a
// description and size × 1.3 lexemes with one sense each, written with the same
// rules as the enrichment (LEXEME_RULES) so the entries validate the same way.
import type { GenerateRequest } from "../client";
import { COLLECTION_DESCRIPTION_MAX, COLLECTION_TITLE_MAX } from "../schemas/collection";
import { LEXEME_RULES, LEXICOGRAPHER_ROLE } from "./enrich";

/**
 * Lexemes asked for a collection of `size` senses: size × 1.3 rounded up
 * (10 -> 13), so discarded or already known entries still leave `size`.
 * Integer arithmetic: 10 * 1.3 is 13.000000000000002 in floating point.
 */
export const collectionEntryCount = (size: number): number => Math.ceil((size * 13) / 10);

/** What the user asked for: a topic or a German text, and the collection size. */
export interface CollectionPromptInput {
  topic: string | null;
  text: string | null;
  size: number;
}

/** Entry rules shared by the collection and expand prompts (src/ai/prompts/expand.ts). */
export const COLLECTION_ENTRY_RULES = `- Return exactly the number of entries requested, ordered from most to least useful, each a different lexeme.
- Only open classes (noun, verb, adjective, adverb, expression, other): no articles, pronouns, prepositions or conjunctions.
- Each entry has exactly ONE sense: the one that fits the topic or the text, with its own example sentence. Fill the lexeme grammar in full as described below.`;

const COLLECTION_TASK = `TASK
You build a vocabulary collection for a Spanish-speaking learner of German.
- Return "title" (Spanish, at most ${COLLECTION_TITLE_MAX} characters) and "description" (Spanish, at most ${COLLECTION_DESCRIPTION_MAX} characters, what the collection covers).
${COLLECTION_ENTRY_RULES}
- With a topic: words that are really useful for it. Follow what the learner writes: if they ask for verbs (or nouns, adjectives...), return only that class.
- With a German text: its vocabulary as lemmas, never inflected forms (ging -> gehen, Häuser -> Haus), giving priority to the words with the most content.`;

export const COLLECTION_SYSTEM_INSTRUCTION = [LEXICOGRAPHER_ROLE, COLLECTION_TASK, LEXEME_RULES].join("\n\n");

export function buildCollectionRequest({ topic, text, size }: CollectionPromptInput): GenerateRequest {
  const count = collectionEntryCount(size);
  const lines = topic
    ? [`Topic: ${JSON.stringify(topic.trim())}`, `Return ${count} entries for this topic.`]
    : [
        `German text: ${JSON.stringify((text ?? "").trim())}`,
        `Return ${count} entries with the lemmas (dictionary forms, not the inflected forms of the text) of its most important words.`,
      ];
  return {
    contents: lines.join("\n"),
    config: { systemInstruction: COLLECTION_SYSTEM_INSTRUCTION, temperature: 0.3 },
  };
}
