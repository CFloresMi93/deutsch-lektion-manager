// AI function of the `sentences` job (specs/frases.md): no per-user quota
// (specs/ia-control.md) and no cache (each call asks for new sentences).
import { defineAiFunction } from "./functions";
import { buildSentencesRequest, type SentencesPromptInput } from "./prompts/sentences";
import { SentencesOutputSchema, type SentencesOutput } from "./schemas/sentences";

export const sentencesAiFunction = defineAiFunction<SentencesPromptInput, SentencesOutput>({
  fn: "sentences",
  quota: null,
  output: SentencesOutputSchema,
  request: buildSentencesRequest,
});
