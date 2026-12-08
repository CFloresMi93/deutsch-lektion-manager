/**
 * Deterministic validation of a lexeme before saving (specs/enriquecimiento.md).
 * Pure functions, reused by enrichment, user overrides and AI collections.
 * Rules are data: each one declares the pos it applies to and returns its errors.
 */
import { normalizeText } from "../../lib/text";

export const POS_VALUES = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "preposition",
  "conjunction",
  "pronoun",
  "article",
  "expression",
  "other",
] as const;
export type Pos = (typeof POS_VALUES)[number];

export const GENDERS = ["r", "e", "s"] as const;
export const NOUN_NUMBERS = ["both", "singular", "plural"] as const;
export const AUXILIARIES = ["haben", "sein"] as const;
export const VERB_CLASSES = ["weak", "strong", "mixed", "modal", "irregular"] as const;
export const REFLEXIVES = ["none", "accusative", "dative"] as const;
export const PREPOSITION_CASES = ["accusative", "dative", "genitive"] as const;
export const GOVERNED_CASES = ["accusative", "dative", "genitive", "two-way"] as const;
export const WORD_ORDERS = ["coordinating", "adverb-v2", "subordinating"] as const;
/** Pronoun subtype, stored as the lexeme signature (personal ihr and possessive ihr are two lexemes). */
export const PRONOUN_TYPES = ["personal", "reflexive", "possessive"] as const;
export const INSEPARABLE_PREFIXES = ["be", "emp", "ent", "er", "ge", "miss", "ver", "zer"] as const;
export const MAX_TRANSLATIONS = 3;
export const MAX_NOTE_LENGTH = 60;

export type Auxiliary = (typeof AUXILIARIES)[number];
export type Reflexive = (typeof REFLEXIVES)[number];
export type PrepositionCase = (typeof PREPOSITION_CASES)[number];
export type GovernedCase = (typeof GOVERNED_CASES)[number];
export type WordOrder = (typeof WORD_ORDERS)[number];
export type PronounType = (typeof PRONOUN_TYPES)[number];

export interface NounDraft {
  gender: (typeof GENDERS)[number] | null;
  plural: string | null;
  genitiveSingular: string | null;
  number: (typeof NOUN_NUMBERS)[number];
  nDeclension: boolean;
}

export interface VerbDraft {
  present2sg: string;
  present3sg: string;
  preterite3sg: string;
  participle: string;
  auxiliary: Auxiliary;
  separablePrefix: string | null;
  verbClass: (typeof VERB_CLASSES)[number];
}

export interface AdjectiveDraft {
  comparative: string | null;
  superlative: string | null;
  declinable: boolean;
}

export interface SensePrepositionDraft {
  word: string;
  case: PrepositionCase;
}

export interface SenseDraft {
  translations: string[];
  note: string | null;
  reflexive: Reflexive;
  preposition: SensePrepositionDraft | null;
  auxiliary: Auxiliary | null;
  exampleDe: string | null;
  exampleEs: string | null;
}

/** An open-class lexeme as produced by the AI or by a user override, before saving. */
export interface LexemeDraft {
  lemma: string;
  pos: Pos;
  noun: NounDraft | null;
  verb: VerbDraft | null;
  adjective: AdjectiveDraft | null;
  senses: SenseDraft[];
}

export interface ValidationContext {
  /** Lemmas of the seeded prepositions (lowercase). */
  prepositions: ReadonlySet<string>;
}

export type LexemeValidation = { ok: true; lexeme: LexemeDraft } | { ok: false; errors: string[] };

interface Rule {
  appliesTo: (draft: LexemeDraft) => boolean;
  check: (draft: LexemeDraft, context: ValidationContext) => string[];
}

const ARTICLE = /^(der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines)\s/iu;
const PRONOUN = /^(ich|du|er|sie|es|wir|ihr|man)\s/iu;
const PACKED_ALTERNATIVES = /[/,()]|(^|\s)o(\s|$)/u;
const GRAMMAR_BY_POS = { noun: "noun", verb: "verb", adjective: "adjective" } as const;

const isBlank = (value: string | null | undefined): boolean => !value || value.trim() === "";
const includes = <T extends string>(values: readonly T[], value: unknown): value is T =>
  values.includes(value as T);

/** True when the first letter is an uppercase letter (Ärzte, Öl). */
const startsWithCapital = (text: string): boolean => {
  const first = text.trim().charAt(0);
  return first !== "" && first === first.toUpperCase() && first !== first.toLowerCase();
};

/** True when the remainder after a candidate prefix still looks like a verb stem (vowel before the -en/-n ending). */
function hasStemAfter(infinitive: string, prefix: string): boolean {
  const rest = infinitive.slice(prefix.length);
  const stem = rest.endsWith("en") ? rest.slice(0, -2) : rest.endsWith("n") ? rest.slice(0, -1) : rest;
  return /[aeiouäöüy]/u.test(stem);
}

function inseparablePrefixOf(infinitive: string): string | null {
  const lower = infinitive.toLowerCase();
  const longestFirst = [...INSEPARABLE_PREFIXES].sort((a, b) => b.length - a.length);
  return longestFirst.find((prefix) => lower.startsWith(prefix) && hasStemAfter(lower, prefix)) ?? null;
}

const RULES: Rule[] = [
  {
    appliesTo: () => true,
    check: (draft) => {
      const errors: string[] = [];
      if (isBlank(draft.lemma)) errors.push("lemma: must not be empty");
      if (!includes(POS_VALUES, draft.pos)) errors.push(`pos: unknown value «${String(draft.pos)}»`);
      if (draft.senses.length === 0) errors.push("senses: at least one sense is required");
      for (const [pos, key] of Object.entries(GRAMMAR_BY_POS)) {
        const filled = draft[key] !== null;
        if (draft.pos === pos && !filled) errors.push(`${key}: required for pos ${pos}`);
        if (draft.pos !== pos && filled) errors.push(`${key}: must be null for pos ${draft.pos}`);
      }
      return errors;
    },
  },
  {
    appliesTo: (draft) => draft.pos === "noun" && draft.noun !== null,
    check: (draft) => {
      const noun = draft.noun!;
      const errors: string[] = [];
      if (!startsWithCapital(draft.lemma)) errors.push("lemma: a noun starts with a capital letter");
      if (!includes(NOUN_NUMBERS, noun.number)) errors.push("noun.number: must be both, singular or plural");
      if (noun.number !== "plural" && !includes(GENDERS, noun.gender)) errors.push("noun.gender: must be r, e or s");
      if (noun.number !== "singular" && isBlank(noun.plural)) {
        errors.push("noun.plural: required unless number is singular");
      }
      for (const key of ["plural", "genitiveSingular"] as const) {
        const value = noun[key];
        if (value && ARTICLE.test(value.trim())) errors.push(`noun.${key}: must not include an article`);
      }
      return errors;
    },
  },
  {
    appliesTo: (draft) => draft.pos === "verb" && draft.verb !== null,
    check: (draft) => {
      const verb = draft.verb!;
      const errors: string[] = [];
      const forms = ["present2sg", "present3sg", "preterite3sg", "participle"] as const;
      for (const key of forms) {
        if (isBlank(verb[key])) errors.push(`verb.${key}: must not be empty`);
        else if (PRONOUN.test(verb[key].trim())) errors.push(`verb.${key}: must not include a pronoun`);
      }
      if (!includes(AUXILIARIES, verb.auxiliary)) errors.push("verb.auxiliary: must be haben or sein");

      const infinitive = draft.lemma.trim().toLowerCase();
      const participle = verb.participle.trim().toLowerCase();
      const prefix = verb.separablePrefix?.trim().toLowerCase() || null;
      if (prefix) {
        if (!infinitive.startsWith(prefix)) errors.push(`lemma: must start with the separable prefix «${prefix}»`);
        for (const key of ["present3sg", "present2sg", "preterite3sg"] as const) {
          if (!isBlank(verb[key]) && !verb[key].trim().toLowerCase().endsWith(` ${prefix}`)) {
            errors.push(`verb.${key}: must end with « ${prefix}»`);
          }
        }
        if (!participle.startsWith(prefix)) errors.push(`verb.participle: must start with the prefix «${prefix}»`);
      }

      const sepLength = prefix && infinitive.startsWith(prefix) ? prefix.length : 0;
      const base = infinitive.slice(sepLength);
      const inseparable = inseparablePrefixOf(base);
      if (inseparable && participle.slice(sepLength).startsWith(`ge${inseparable}`)) {
        errors.push(`verb.participle: no «ge» before the inseparable prefix «${inseparable}»`);
      }
      return errors;
    },
  },
  {
    appliesTo: (draft) => draft.pos === "adjective" && draft.adjective !== null,
    check: (draft) => {
      const { comparative, superlative } = draft.adjective!;
      return isBlank(comparative) === isBlank(superlative)
        ? []
        : ["adjective: comparative and superlative are both null or both filled"];
    },
  },
  {
    appliesTo: () => true,
    check: (draft, context) =>
      draft.senses.flatMap((sense, index) => {
        const at = `senses[${index}]`;
        const errors: string[] = [];
        if (sense.translations.length < 1 || sense.translations.length > MAX_TRANSLATIONS) {
          errors.push(`${at}.translations: 1 to ${MAX_TRANSLATIONS} translations`);
        }
        for (const translation of sense.translations) {
          if (isBlank(translation)) errors.push(`${at}.translations: must not be empty`);
          else if (PACKED_ALTERNATIVES.test(translation)) {
            errors.push(
              `${at}.translations: «${translation}» must be a single translation without «o», «/», «,» or parentheses`,
            );
          }
        }
        if (!includes(REFLEXIVES, sense.reflexive)) errors.push(`${at}.reflexive: must be none, accusative or dative`);
        if (sense.auxiliary !== null && !includes(AUXILIARIES, sense.auxiliary)) {
          errors.push(`${at}.auxiliary: must be haben, sein or null`);
        }
        if (sense.note !== null && sense.note.length > MAX_NOTE_LENGTH) {
          errors.push(`${at}.note: at most ${MAX_NOTE_LENGTH} characters`);
        }
        if (sense.preposition) {
          if (!context.prepositions.has(sense.preposition.word)) {
            errors.push(`${at}.preposition: «${sense.preposition.word}» is not a known preposition`);
          }
          if (!includes(PREPOSITION_CASES, sense.preposition.case)) {
            errors.push(`${at}.preposition.case: must be accusative, dative or genitive`);
          }
        }
        return errors;
      }),
  },
];

/** Same use = same reflexive and same preposition (word and case). */
function sameUse(a: SenseDraft, b: SenseDraft): boolean {
  return (
    a.reflexive === b.reflexive &&
    (a.preposition?.word ?? null) === (b.preposition?.word ?? null) &&
    (a.preposition?.case ?? null) === (b.preposition?.case ?? null)
  );
}

function cleanSense(sense: SenseDraft): SenseDraft {
  const translations = [...new Set(sense.translations.map(normalizeText))];
  const preposition = sense.preposition
    ? { word: sense.preposition.word.trim().toLowerCase(), case: sense.preposition.case }
    : null;
  return { ...sense, translations, preposition };
}

function combine(kept: SenseDraft, other: SenseDraft): SenseDraft {
  return {
    translations: [...new Set([...kept.translations, ...other.translations])].slice(0, MAX_TRANSLATIONS),
    note: kept.note ?? other.note,
    reflexive: kept.reflexive,
    preposition: kept.preposition,
    auxiliary: kept.auxiliary ?? other.auxiliary,
    exampleDe: kept.exampleDe ?? other.exampleDe,
    exampleEs: kept.exampleEs ?? other.exampleEs,
  };
}

/**
 * Normalizes translations (trimmed, lowercase, no duplicates) and merges senses with the
 * same use and at least one common translation into the first of them (AC-ENRIQ-06).
 * Merging is repeated until stable, so chains of shared translations end in one sense.
 */
export function mergeSenses(senses: readonly SenseDraft[]): SenseDraft[] {
  let result = senses.map(cleanSense);
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < result.length; i++) {
      for (let j = i + 1; j < result.length; j++) {
        const a = result[i]!;
        const b = result[j]!;
        if (sameUse(a, b) && a.translations.some((t) => b.translations.includes(t))) {
          result = [...result.slice(0, i), combine(a, b), ...result.slice(i + 1, j), ...result.slice(j + 1)];
          changed = true;
          break outer;
        }
      }
    }
  }
  return result;
}

/** Validates a draft; on success returns it with trimmed lemma and merged, normalized senses. */
export function validateLexeme(draft: LexemeDraft, context: ValidationContext): LexemeValidation {
  const lexeme: LexemeDraft = { ...draft, lemma: draft.lemma.trim(), senses: mergeSenses(draft.senses) };
  const errors = RULES.filter((rule) => rule.appliesTo(lexeme)).flatMap((rule) => rule.check(lexeme, context));
  return errors.length === 0 ? { ok: true, lexeme } : { ok: false, errors };
}
