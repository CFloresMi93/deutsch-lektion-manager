// AI function of POST /ai/review (specs/frases.md): flash-lite first, spends
// `rework`, cached globally by sentence and normalized answer.
import { normalizeText } from "../lib/text";
import { defineAiFunction } from "./functions";
import { buildReviewRequest } from "./prompts/review";
import { ReviewOutputSchema, type ReviewOutput } from "./schemas/review";

export interface ReviewAiInput {
  sentenceId: string;
  es: string;
  accepted: readonly string[];
  answer: string;
}

export const reviewAiFunction = defineAiFunction<ReviewAiInput, ReviewOutput>({
  fn: "review",
  quota: "rework",
  output: ReviewOutputSchema,
  request: buildReviewRequest,
  cacheParts: ({ sentenceId, answer }) => [sentenceId, normalizeText(answer)],
});
