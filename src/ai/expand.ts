// AI function of the `expand` job (specs/colecciones-ia-ampliar.md): one call
// with the expand prompt. No quota here (POST /ai/collections/:id/expand
// reserved the unit) and no cache (each batch depends on the collection now).
import { defineAiFunction } from "./functions";
import { buildExpandRequest, type ExpandPromptInput } from "./prompts/expand";
import { ExpandOutputSchema, type ExpandOutput } from "./schemas/collection";

export const expandAiFunction = defineAiFunction<ExpandPromptInput, ExpandOutput>({
  fn: "collections",
  quota: null,
  output: ExpandOutputSchema,
  request: buildExpandRequest,
});
