// POST /ai/chat (specs/minichat.md): translate with breakdown or explain, through
// the chat AI functions (global cache without `previous`, then `chat` quota).
import { chatAiFunctions } from "../ai/chat";
import { runAiFunction } from "../ai/functions";
import type { ChatPromptInput } from "../ai/prompts/chat";
import type { ChatExplainOutput, ChatTranslateOutput } from "../ai/schemas/chat";
import type { AiChatInput } from "../validators/ai.validator";

export type ChatAnswer =
  | ({ mode: "translate" } & ChatTranslateOutput & { cached: boolean })
  | ({ mode: "explain" } & ChatExplainOutput & { cached: boolean });

class ChatService {
  async ask(userId: string, { mode, text, previous }: AiChatInput): Promise<ChatAnswer> {
    const input: ChatPromptInput = { text, previous };
    if (mode === "translate") {
      const { value, cached } = await runAiFunction(chatAiFunctions.translate, input, userId);
      return { mode, ...value, cached };
    }
    const { value, cached } = await runAiFunction(chatAiFunctions.explain, input, userId);
    return { mode, ...value, cached };
  }
}

export const chatService = new ChatService();
