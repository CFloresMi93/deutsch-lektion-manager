// Expand prompt (specs/colecciones-ia-ampliar.md): one call that returns
// size × 1.3 NEW lexemes on the topic of an existing collection, with the
// entry rules and schema of the collection prompt so they validate the same way.
import type { GenerateRequest } from "../client";
import { COLLECTION_ENTRY_RULES, collectionEntryCount } from "./collection";
import { LEXEME_RULES, LEXICOGRAPHER_ROLE } from "./enrich";

/** The collection to expand and what the user asked for. */
export interface ExpandPromptInput {
  title: string;
  description: string | null;
  /** Lemmas already in the collection, most recent first (at most EXPAND_MAX_LEMMAS). */
  lemmas: string[];
  size: number;
  hint: string | null;
}

const EXPAND_TASK = `TASK
You add new words to an existing vocabulary collection of a Spanish-speaking learner of German.
- The topic is the collection's title, description and the words it already has.
- Never return a lemma of the existing list: every entry is a new word on the same topic.
- If the learner gives a hint, follow it, always inside the collection's topic.
${COLLECTION_ENTRY_RULES}`;

export const EXPAND_SYSTEM_INSTRUCTION = [LEXICOGRAPHER_ROLE, EXPAND_TASK, LEXEME_RULES].join("\n\n");

export function buildExpandRequest({ title, description, lemmas, size, hint }: ExpandPromptInput): GenerateRequest {
  const lines = [
    `Collection title: ${JSON.stringify(title)}`,
    `Collection description: ${JSON.stringify(description ?? "")}`,
    `Existing lemmas (do not repeat them): ${JSON.stringify(lemmas)}`,
    ...(hint ? [`Hint: ${JSON.stringify(hint.trim())}`] : []),
    `Return ${collectionEntryCount(size)} new entries for this collection.`,
  ];
  return {
    contents: lines.join("\n"),
    config: { systemInstruction: EXPAND_SYSTEM_INSTRUCTION, temperature: 0.3 },
  };
}
