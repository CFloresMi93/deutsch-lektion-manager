// Free Gemini models per AI function (specs/enriquecimiento.md "Modelos").
// The only place that names models: add or reorder them here, never elsewhere.

/** Free Flash models, tried first for the heavy functions. */
export const FLASH_MODELS = [
  "gemini-2.5-flash",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
] as const;

/** Free flash-lite models, tried first for the light functions. */
export const FLASH_LITE_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"] as const;

/** Every model the backend may call: the current free list, no paid models. */
export const FREE_MODELS: readonly string[] = [...FLASH_MODELS, ...FLASH_LITE_MODELS];

const FLASH_FIRST: readonly string[] = [...FLASH_MODELS, ...FLASH_LITE_MODELS];
const LITE_FIRST: readonly string[] = [...FLASH_LITE_MODELS, ...FLASH_MODELS];

/** Model fallback order for each AI function. */
export const MODELS_BY_FUNCTION = {
  enrich: FLASH_FIRST,
  corrections: FLASH_FIRST,
  collections: FLASH_FIRST,
  sentences: FLASH_FIRST,
  chat: LITE_FIRST,
  review: LITE_FIRST,
} as const satisfies Record<string, readonly string[]>;

export type AiFunction = keyof typeof MODELS_BY_FUNCTION;

export function modelsFor(fn: AiFunction): readonly string[] {
  return MODELS_BY_FUNCTION[fn];
}
