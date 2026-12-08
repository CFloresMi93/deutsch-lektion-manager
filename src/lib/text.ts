/**
 * The single text-normalization utility (specs/01-architecture.md):
 * used by search, validation, the AI cache and review.
 */

const OPENING_PUNCTUATION = /^[¿¡\s]+/u;
const FINAL_PUNCTUATION = /[\s.,;:!?…]+$/u;
const GERMAN_LETTERS: Record<string, string> = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  Ä: "Ae",
  Ö: "Oe",
  Ü: "Ue",
  ß: "ss",
  ẞ: "SS",
};
const COMBINING_MARKS = /\p{M}/gu;

/** Trim, join inner whitespace, lowercase and drop opening (¿¡) and final punctuation. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    .replace(OPENING_PUNCTUATION, "")
    .replace(FINAL_PUNCTUATION, "")
    .toLowerCase();
}

/** ä→ae, ö→oe, ü→ue, ß→ss (case preserved). */
export function foldGerman(text: string): string {
  return text.normalize("NFC").replace(/[äöüÄÖÜßẞ]/gu, (letter) => GERMAN_LETTERS[letter] ?? letter);
}

/** Drop Spanish accents (á→a, é→e…) but keep ñ. */
function stripAccents(text: string): string {
  return text
    .split("ñ")
    .map((part) => part.normalize("NFD").replace(COMBINING_MARKS, "").normalize("NFC"))
    .join("ñ");
}

/** Search key for lemma_search and translations_search: normalized, German folded, accents removed. */
export function searchKey(text: string): string {
  return stripAccents(foldGerman(normalizeText(text)));
}

/** Escapes LIKE wildcards (`\`, `%`, `_`) so `value` is matched literally. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
