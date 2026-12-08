/**
 * Closed word classes (specs/modelo-datos.md "Clases cerradas sembradas"): articles,
 * pronouns, prepositions and conjunctions, written once as data. The data migration
 * drizzle/0011_seed_closed_classes.sql is generated from this file
 * (`bun run seed:closed-classes`, see ./closed-classes-sql.ts) and inserts them with
 * seeded = true; tests check that both match.
 */
import type { GovernedCase, Pos, PronounType, WordOrder } from "../../ai/validate/lexeme";
import { signatureOf } from "../../lib/lexeme-signature";

export interface ClosedClassLexeme {
  lemma: string;
  pos: Extract<Pos, "article" | "pronoun" | "preposition" | "conjunction">;
  /** The single seeded sense: 1-3 Spanish translations and an optional note. */
  translations: string[];
  note?: string;
  pronoun?: { type: PronounType };
  preposition?: { governedCase: GovernedCase; contractions: Record<string, string> };
  conjunction?: { wordOrder: WordOrder };
}

/** Unique key of a lexeme: (lemma, pos, signature). */
export interface LexemeKey {
  lemma: string;
  pos: Pos;
  signature: string;
}

const article = (lemma: string, ...translations: string[]): ClosedClassLexeme => ({ lemma, pos: "article", translations });

const pronoun = (type: PronounType, lemma: string, translations: string[], note?: string): ClosedClassLexeme => ({
  lemma,
  pos: "pronoun",
  translations,
  ...(note ? { note } : {}),
  pronoun: { type },
});

const preposition = (
  governedCase: GovernedCase,
  lemma: string,
  translations: string[],
  contractions: Record<string, string> = {},
): ClosedClassLexeme => ({ lemma, pos: "preposition", translations, preposition: { governedCase, contractions } });

const conjunction = (wordOrder: WordOrder, lemma: string, ...translations: string[]): ClosedClassLexeme => ({
  lemma,
  pos: "conjunction",
  translations,
  conjunction: { wordOrder },
});

export const ARTICLES: ClosedClassLexeme[] = [
  article("der", "el"),
  article("die", "la", "los", "las"),
  article("das", "lo", "el"),
  article("ein", "un", "una"),
  article("kein", "ningún", "ninguna"),
];

export const PRONOUNS: ClosedClassLexeme[] = [
  pronoun("personal", "ich", ["yo"]),
  pronoun("personal", "du", ["tú"]),
  pronoun("personal", "er", ["él"]),
  pronoun("personal", "sie", ["ella", "ellos", "ellas"]),
  pronoun("personal", "es", ["ello", "lo"]),
  pronoun("personal", "wir", ["nosotros", "nosotras"]),
  pronoun("personal", "ihr", ["vosotros", "vosotras"]),
  pronoun("personal", "Sie", ["usted", "ustedes"]),
  pronoun("reflexive", "sich", ["se"]),
  pronoun("possessive", "mein", ["mi"]),
  pronoun("possessive", "dein", ["tu"]),
  pronoun("possessive", "sein", ["su"], "de él o de ello"),
  pronoun("possessive", "ihr", ["su"], "de ella o de ellos"),
  pronoun("possessive", "unser", ["nuestro", "nuestra"]),
  pronoun("possessive", "euer", ["vuestro", "vuestra"]),
  pronoun("possessive", "Ihr", ["su"], "de usted o de ustedes"),
];

export const PREPOSITIONS: ClosedClassLexeme[] = [
  preposition("accusative", "bis", ["hasta"]),
  preposition("accusative", "durch", ["por", "a través de"], { das: "durchs" }),
  preposition("accusative", "entlang", ["a lo largo de"]),
  preposition("accusative", "für", ["para", "por"], { das: "fürs" }),
  preposition("accusative", "gegen", ["contra"]),
  preposition("accusative", "ohne", ["sin"]),
  preposition("accusative", "um", ["alrededor de", "a las"], { das: "ums" }),
  preposition("dative", "ab", ["desde", "a partir de"]),
  preposition("dative", "aus", ["de", "desde"]),
  preposition("dative", "außer", ["excepto", "salvo"]),
  preposition("dative", "bei", ["en casa de", "junto a", "cerca de"], { dem: "beim" }),
  preposition("dative", "gegenüber", ["enfrente de"]),
  preposition("dative", "mit", ["con"]),
  preposition("dative", "nach", ["a", "después de", "según"]),
  preposition("dative", "seit", ["desde", "desde hace"]),
  preposition("dative", "von", ["de", "desde"], { dem: "vom" }),
  preposition("dative", "zu", ["a", "hacia"], { dem: "zum", der: "zur" }),
  preposition("genitive", "anstatt", ["en lugar de"]),
  preposition("genitive", "außerhalb", ["fuera de"]),
  preposition("genitive", "innerhalb", ["dentro de"]),
  preposition("genitive", "statt", ["en vez de"]),
  preposition("genitive", "trotz", ["a pesar de"]),
  preposition("genitive", "während", ["durante"]),
  preposition("genitive", "wegen", ["a causa de", "por"]),
  preposition("two-way", "an", ["en", "junto a", "a"], { dem: "am", das: "ans" }),
  preposition("two-way", "auf", ["sobre", "en"], { das: "aufs" }),
  preposition("two-way", "hinter", ["detrás de"], { das: "hinters" }),
  preposition("two-way", "in", ["en", "dentro de"], { dem: "im", das: "ins" }),
  preposition("two-way", "neben", ["al lado de", "junto a"]),
  preposition("two-way", "über", ["sobre", "encima de"], { das: "übers" }),
  preposition("two-way", "unter", ["debajo de", "bajo"], { das: "unters" }),
  preposition("two-way", "vor", ["delante de", "antes de"], { das: "vors" }),
  preposition("two-way", "zwischen", ["entre"]),
];

export const CONJUNCTIONS: ClosedClassLexeme[] = [
  conjunction("coordinating", "aber", "pero"),
  conjunction("coordinating", "denn", "pues", "porque"),
  conjunction("coordinating", "oder", "o"),
  conjunction("coordinating", "sondern", "sino"),
  conjunction("coordinating", "und", "y"),
  conjunction("adverb-v2", "also", "así que", "por tanto"),
  conjunction("adverb-v2", "außerdem", "además"),
  conjunction("adverb-v2", "dann", "luego", "entonces"),
  conjunction("adverb-v2", "darum", "por eso"),
  conjunction("adverb-v2", "deshalb", "por eso", "por lo tanto"),
  conjunction("adverb-v2", "deswegen", "por eso"),
  conjunction("adverb-v2", "sonst", "si no", "de lo contrario"),
  conjunction("adverb-v2", "trotzdem", "sin embargo", "a pesar de eso"),
  conjunction("subordinating", "als", "cuando"),
  conjunction("subordinating", "bevor", "antes de que"),
  conjunction("subordinating", "bis", "hasta que"),
  conjunction("subordinating", "da", "como", "ya que"),
  conjunction("subordinating", "damit", "para que"),
  conjunction("subordinating", "dass", "que"),
  conjunction("subordinating", "nachdem", "después de que"),
  conjunction("subordinating", "ob", "si"),
  conjunction("subordinating", "obwohl", "aunque"),
  conjunction("subordinating", "seit", "desde que"),
  conjunction("subordinating", "sobald", "en cuanto"),
  conjunction("subordinating", "während", "mientras"),
  conjunction("subordinating", "weil", "porque"),
  conjunction("subordinating", "wenn", "si", "cuando"),
];

export const CLOSED_CLASSES: readonly ClosedClassLexeme[] = [...ARTICLES, ...PRONOUNS, ...PREPOSITIONS, ...CONJUNCTIONS];

export const closedClassKey = (entry: ClosedClassLexeme): LexemeKey => ({
  lemma: entry.lemma,
  pos: entry.pos,
  signature: signatureOf(entry),
});

function findKey(lemma: string, pos: Pos, type?: PronounType): LexemeKey {
  const entry = CLOSED_CLASSES.find((e) => e.lemma === lemma && e.pos === pos && e.pronoun?.type === type);
  if (!entry) throw new Error(`closed class not found: ${lemma} (${pos})`);
  return closedClassKey(entry);
}

/** Declension endings of ein, kein and the possessives. */
const EIN_ENDINGS = ["e", "en", "em", "er", "es"] as const;

const declinedForms = (stem: string, key: LexemeKey) => EIN_ENDINGS.map((ending) => [`${stem}${ending}`, key] as const);

/**
 * Declined forms that resolve to their seeded lexeme without AI (POST /words/enrich).
 * Keys are the exact written forms (case matters: ihre -> ihr, Ihre -> Ihr).
 */
export const DECLINED_FORMS: ReadonlyMap<string, LexemeKey> = new Map<string, LexemeKey>([
  ...(["den", "dem", "des"] as const).map((form) => [form, findKey("der", "article")] as const),
  ...declinedForms("ein", findKey("ein", "article")),
  ...declinedForms("kein", findKey("kein", "article")),
  ["mich", findKey("ich", "pronoun", "personal")],
  ["mir", findKey("ich", "pronoun", "personal")],
  ["dich", findKey("du", "pronoun", "personal")],
  ["dir", findKey("du", "pronoun", "personal")],
  ["ihn", findKey("er", "pronoun", "personal")],
  ["ihm", findKey("er", "pronoun", "personal")],
  ["uns", findKey("wir", "pronoun", "personal")],
  ["euch", findKey("ihr", "pronoun", "personal")],
  ...(
    [["mein", "mein"], ["dein", "dein"], ["sein", "sein"], ["ihr", "ihr"], ["unser", "unser"], ["eur", "euer"], ["Ihr", "Ihr"]] as const
  ).flatMap(([stem, lemma]) => declinedForms(stem, findKey(lemma, "pronoun", "possessive"))),
]);
