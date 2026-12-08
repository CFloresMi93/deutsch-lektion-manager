/**
 * The `patch` of a user override (specs/correcciones.md): only what changes,
 * grammar fields of `noun`, `verb` or `adjective` and, per sense id,
 * `translations` and `note`. Pure functions to merge patches and to drop the
 * values equal to the global version.
 */
import type { AdjectiveDraft, NounDraft, VerbDraft } from "../ai/validate/lexeme";

export interface SensePatch {
  translations?: string[];
  note?: string | null;
}

export interface OverridePatch {
  noun?: Partial<NounDraft>;
  verb?: Partial<VerbDraft>;
  adjective?: Partial<AdjectiveDraft>;
  /** Keyed by sense id. */
  senses?: Record<string, SensePatch>;
}

export const PATCH_GRAMMAR_KEYS = ["noun", "verb", "adjective"] as const;
export type PatchGrammarKey = (typeof PATCH_GRAMMAR_KEYS)[number];

/** The global values a patch is compared with. */
export interface PatchBase {
  noun: NounDraft | null;
  verb: VerbDraft | null;
  adjective: AdjectiveDraft | null;
  senses: ReadonlyMap<string, { translations: readonly string[]; note: string | null }>;
}

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Keys of `object` whose value is not undefined. */
const definedEntries = (object: object) => Object.entries(object).filter(([, value]) => value !== undefined);

/** `update` over `current`, field by field (an absent field keeps the current value). */
export function mergePatches(current: OverridePatch, update: OverridePatch): OverridePatch {
  const merged: OverridePatch = { ...current };
  for (const key of PATCH_GRAMMAR_KEYS) {
    if (update[key]) merged[key] = { ...current[key], ...Object.fromEntries(definedEntries(update[key])) };
  }
  if (update.senses) {
    const senses = { ...current.senses };
    for (const [id, sense] of Object.entries(update.senses)) {
      senses[id] = { ...senses[id], ...Object.fromEntries(definedEntries(sense)) };
    }
    merged.senses = senses;
  }
  return merged;
}

/** The patch without the values equal to `base` (nor senses `base` lacks); `null` when nothing is left. */
export function prunePatch(patch: OverridePatch, base: PatchBase): OverridePatch | null {
  const pruned: OverridePatch = {};
  for (const key of PATCH_GRAMMAR_KEYS) {
    const global = base[key] as Record<string, unknown> | null;
    const fields = patch[key];
    if (!global || !fields) continue;
    const changed = definedEntries(fields).filter(([field, value]) => !sameValue(global[field], value));
    if (changed.length > 0) (pruned as Record<string, unknown>)[key] = Object.fromEntries(changed);
  }
  const senses: Record<string, SensePatch> = {};
  for (const [id, sense] of Object.entries(patch.senses ?? {})) {
    const global = base.senses.get(id);
    if (!global) continue;
    const changed = definedEntries(sense).filter(
      ([field, value]) => !sameValue(global[field as keyof SensePatch], value),
    );
    if (changed.length > 0) senses[id] = Object.fromEntries(changed);
  }
  if (Object.keys(senses).length > 0) pruned.senses = senses;
  return Object.keys(pruned).length > 0 ? pruned : null;
}
