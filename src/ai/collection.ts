// AI function of the `collection` job (specs/colecciones-ia.md): one call with
// the collection prompt. No quota here (POST /ai/collections reserved the unit)
// and no cache (each request builds a new collection for its user).
import { defineAiFunction } from "./functions";
import { buildCollectionRequest, type CollectionPromptInput } from "./prompts/collection";
import { CollectionOutputSchema, type CollectionOutput } from "./schemas/collection";

export const collectionAiFunction = defineAiFunction<CollectionPromptInput, CollectionOutput>({
  fn: "collections",
  quota: null,
  output: CollectionOutputSchema,
  request: buildCollectionRequest,
});
