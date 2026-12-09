// Mini chat prompts (specs/minichat.md): short (≤ 300 words each), one per mode.
// The content holds only the question and, for a follow-up, the one previous
// exchange.
import type { GenerateRequest } from "../client";
import { CHAT_MAX_OUTPUT_TOKENS } from "../config";
import { MAX_EXPLAIN_WORDS } from "../schemas/chat";
import { POS_VALUES } from "../validate/lexeme";

export const CHAT_MODES = ["translate", "explain"] as const;
export type ChatMode = (typeof CHAT_MODES)[number];

export interface ChatExchange {
  text: string;
  answer: string;
}

export interface ChatPromptInput {
  text: string;
  previous: ChatExchange | null;
}

const INPUT = `INPUT
JSON with "text" (the user's message) and, for a follow-up question, "previous" (the user's earlier message and your earlier answer).`;

export const CHAT_SYSTEM_INSTRUCTIONS: Record<ChatMode, string> = {
  translate: `You are a translator between Spanish and German for Spanish-speaking learners of German.

${INPUT}

TASK
- Detect whether "text" is Spanish or German ("sourceLanguage": "es" or "de") and translate it into the other language: natural, correct and with the same meaning.
- "breakdown": every word of the German sentence (the original or your translation), in order. "surface" exactly as it appears, "lemma" in dictionary form (infinitive, nominative singular, masculine singular article "der"), "pos" one of: ${POS_VALUES.join(", ")}. Skip punctuation.
- "note": one short sentence in Spanish only when something is really useful (a separable verb, a case, a false friend); otherwise null.`,
  explain: `You are a German teacher for Spanish speakers.

${INPUT}

TASK
- Answer the question in Spanish, clearly and correctly, in at most ${MAX_EXPLAIN_WORDS} words.
- "example": one short German sentence with its Spanish translation when it helps; otherwise null.
- If the question is not about the German language, answer briefly that you only help with German and set "example" to null.`,
};

export function buildChatRequest(mode: ChatMode, { text, previous }: ChatPromptInput): GenerateRequest {
  return {
    contents: JSON.stringify(previous ? { previous, text } : { text }),
    config: {
      systemInstruction: CHAT_SYSTEM_INSTRUCTIONS[mode],
      temperature: 0.2,
      maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
    },
  };
}
