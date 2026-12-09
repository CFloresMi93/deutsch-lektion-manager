// Structured output of the review prompt (specs/frases.md «POST /ai/review»):
// whether the learner's German answer is a correct translation and why.
import { z } from "zod";

/** Longest explanation (one Spanish sentence). */
export const MAX_REVIEW_EXPLANATION = 140;

export const ReviewOutputSchema = z.object({
  correct: z.boolean().describe("true when the answer is a correct German translation with the same meaning"),
  explanation: z
    .string()
    .trim()
    .min(1)
    .max(MAX_REVIEW_EXPLANATION)
    .describe(`one sentence in Spanish, at most ${MAX_REVIEW_EXPLANATION} characters`),
});

export type ReviewOutput = z.infer<typeof ReviewOutputSchema>;
