// Fake answers of the chat prompts (src/ai/prompts/chat.ts): the AI output of the
// shared examples ai-chat-translate.json and ai-chat-explain.json, that is their
// `data` without the fields the backend adds (`mode`, `cached`).
import translateExample from "../../specs/ejemplos-api/ai-chat-translate.json";
import explainExample from "../../specs/ejemplos-api/ai-chat-explain.json";
import { CHAT_SYSTEM_INSTRUCTIONS, type ChatMode } from "../../src/ai/prompts/chat";
import { fakeGemini } from "./fake-gemini";

function aiOutputOf(example: { body: { data: Record<string, unknown> } }) {
  const { mode: _mode, cached: _cached, ...output } = example.body.data;
  return output;
}

export const TRANSLATE_TEXT = "Mañana tengo que llamar al médico.";
export const EXPLAIN_TEXT = "¿Por qué se dice «mit dem Zug» y no «mit den Zug»?";
export const TRANSLATION = aiOutputOf(translateExample);
export const EXPLANATION = aiOutputOf(explainExample);

/** Fake Gemini calls made with the system prompt of a chat mode. */
export const chatCalls = (mode: ChatMode) => fakeGemini.callsWith(CHAT_SYSTEM_INSTRUCTIONS[mode]);
