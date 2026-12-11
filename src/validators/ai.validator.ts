import { z } from "zod";
import { CHAT_MODES } from "../ai/prompts/chat";

export const AI_COLLECTION_SIZES = [10, 20, 30] as const;

/**
 * POST /ai/collections (specs/api-v2.md): a topic (3–120) or a German text
 * (20–1500), exactly one of them, and the number of senses (10, 20 or 30).
 */
export const aiCollectionSchema = z
  .strictObject({
    topic: z.string().trim().min(3).max(120).nullable().default(null),
    text: z.string().trim().min(20).max(1500).nullable().default(null),
    size: z.union(AI_COLLECTION_SIZES.map((size) => z.literal(size))),
  })
  .refine((input) => (input.topic === null) !== (input.text === null), {
    message: "Exactly one of topic and text is required",
    path: ["topic"],
  });

export type AiCollectionInput = z.output<typeof aiCollectionSchema>;

/**
 * POST /ai/collections/:id/expand (specs/api-v2.md): the number of new senses
 * (10, 20 or 30) and an optional hint (3–120) or null.
 */
export const aiExpandSchema = z.strictObject({
  size: z.union(AI_COLLECTION_SIZES.map((size) => z.literal(size))),
  hint: z.string().trim().min(3).max(120).nullable().default(null),
});

export type AiExpandInput = z.output<typeof aiExpandSchema>;

export const aiJobIdParamSchema = z.object({
  id: z.uuid(),
});

/** POST /ai/review (specs/api-v2.md): a bank sentence and the learner's German answer (1–300). */
export const aiReviewSchema = z.strictObject({
  sentenceId: z.uuid(),
  answer: z.string().trim().min(1).max(300),
});

/**
 * POST /ai/chat (specs/api-v2.md, specs/minichat.md): a message (1–300) and at
 * most one previous exchange (text ≤ 300, answer ≤ 1500).
 */
export const aiChatSchema = z.strictObject({
  mode: z.enum(CHAT_MODES),
  text: z.string().trim().min(1).max(300),
  previous: z
    .strictObject({
      text: z.string().trim().min(1).max(300),
      answer: z.string().trim().min(1).max(1500),
    })
    .nullable()
    .default(null),
});

export type AiChatInput = z.output<typeof aiChatSchema>;
