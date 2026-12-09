// AI functions of POST /ai/chat (specs/minichat.md): flash-lite first, spend
// `chat`, cached globally by mode and normalized text only without `previous`.
import { normalizeText } from "../lib/text";
import { defineAiFunction } from "./functions";
import { buildChatRequest, type ChatMode, type ChatPromptInput } from "./prompts/chat";
import {
  ChatExplainOutputSchema,
  ChatTranslateOutputSchema,
  MAX_EXPLAIN_WORDS,
  wordCount,
} from "./schemas/chat";

const cacheParts = (mode: ChatMode) => ({ text, previous }: ChatPromptInput) =>
  previous ? null : [mode, normalizeText(text)];

export const chatAiFunctions = {
  translate: defineAiFunction({
    fn: "chat",
    quota: "chat",
    output: ChatTranslateOutputSchema,
    request: (input: ChatPromptInput) => buildChatRequest("translate", input),
    cacheParts: cacheParts("translate"),
  }),
  explain: defineAiFunction({
    fn: "chat",
    quota: "chat",
    output: ChatExplainOutputSchema,
    request: (input: ChatPromptInput) => buildChatRequest("explain", input),
    cacheParts: cacheParts("explain"),
    check: ({ answer }) =>
      wordCount(answer) > MAX_EXPLAIN_WORDS ? [`answer has more than ${MAX_EXPLAIN_WORDS} words`] : [],
  }),
} as const;
