// Zod schema -> Gemini `responseSchema` (OpenAPI 3 subset).
import { z } from "zod";

/**
 * Gemini generates properties in alphabetical order unless `propertyOrdering`
 * is given. Fixing it to the Zod definition order makes the model write, for
 * example, `analysis` before `entries` and `pos` before the grammar objects.
 */
function withPropertyOrdering(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(withPropertyOrdering);
  if (!schema || typeof schema !== "object") return schema;

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    result[key] = withPropertyOrdering(value);
  }
  if (result.type === "object" && result.properties && typeof result.properties === "object") {
    result.propertyOrdering = Object.keys(result.properties);
  }
  return result;
}

/** Response schema for Gemini structured output, without the `$schema` meta key. */
export function toGeminiSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _meta, ...clean } = withPropertyOrdering(
    z.toJSONSchema(schema, { target: "openapi-3.0" }),
  ) as Record<string, unknown>;
  return clean;
}
