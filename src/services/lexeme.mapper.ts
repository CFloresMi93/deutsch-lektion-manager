/**
 * The one mapper from database rows to the API v2 `Lexeme`, `Sense` and
 * `CollectionItem` (specs/api-v2.md, specs/modelo-datos.md). Every route builds
 * its lexemes here. Pure: rows in, JSON-ready objects out.
 *
 * Row types use the camelCase names Drizzle gives the v2 columns
 * (`$inferSelect`), so the models of the v2 schema can be passed as they are.
 */
import type { z } from "zod";
import type {
  collectionItemSchema,
  lexemeHeaderSchema,
  lexemeSchema,
  senseSchema,
} from "../contract/schemas";
import type {
  AdjectiveDraft,
  Auxiliary,
  GovernedCase,
  NounDraft,
  Pos,
  PrepositionCase,
  Reflexive,
  VerbDraft,
  WordOrder,
} from "../ai/validate/lexeme";
import { PATCH_GRAMMAR_KEYS, type OverridePatch, type SensePatch } from "./override-patch";

//#region rows

export interface LexemeRow {
  id: string;
  lemma: string;
  pos: Pos;
}

export type NounFormsRow = NounDraft;
export type VerbFormsRow = VerbDraft;
export type AdjectiveFormsRow = AdjectiveDraft;

export interface PrepositionInfoRow {
  governedCase: GovernedCase;
  contractions: Record<string, string>;
}

export interface ConjunctionInfoRow {
  wordOrder: WordOrder;
}

export interface SenseRow {
  id: string;
  order: number;
  translations: string[];
  note: string | null;
  reflexive: Reflexive;
  prepLexemeId: string | null;
  prepCase: PrepositionCase | null;
  auxOverride: Auxiliary | null;
  exampleDe: string | null;
  exampleEs: string | null;
  ownerUserId: string | null;
}

/** A sense row joined with the lemma of its governed preposition (null when it has none). */
export type SenseRecord = SenseRow & { prepLemma: string | null };

/** A lexeme row with the grammar rows that exist for it (each one optional). */
export interface LexemeRecord {
  lexeme: LexemeRow;
  noun?: NounFormsRow | null;
  verb?: VerbFormsRow | null;
  adjective?: AdjectiveFormsRow | null;
  preposition?: PrepositionInfoRow | null;
  conjunction?: ConjunctionInfoRow | null;
}

//#endregion

//#region API shapes (types of the contract schemas)

export type Sense = z.output<typeof senseSchema>;
export type LexemeHeader = z.output<typeof lexemeHeaderSchema>;
export type Lexeme = z.output<typeof lexemeSchema>;
export type CollectionItem = z.output<typeof collectionItemSchema>;

//#endregion

type GrammarKey = "noun" | "verb" | "adjective" | "preposition" | "conjunction";

/** Which grammar object each pos fills; the pos not listed have every grammar object null. */
const GRAMMAR_BY_POS: Partial<Record<Pos, GrammarKey>> = {
  noun: "noun",
  verb: "verb",
  adjective: "adjective",
  preposition: "preposition",
  conjunction: "conjunction",
};

const GRAMMAR_FIELDS = {
  noun: ["gender", "plural", "genitiveSingular", "number", "nDeclension"],
  verb: ["present2sg", "present3sg", "preterite3sg", "participle", "auxiliary", "separablePrefix", "verbClass"],
  adjective: ["comparative", "superlative", "declinable"],
  preposition: ["governedCase", "contractions"],
  conjunction: ["wordOrder"],
} as const satisfies { [K in GrammarKey]: readonly (keyof NonNullable<LexemeRecord[K]>)[] };

function grammarOf<K extends GrammarKey>(record: LexemeRecord, key: K): LexemeHeader[K] {
  if (GRAMMAR_BY_POS[record.lexeme.pos] !== key) return null;
  const row = record[key];
  if (!row) {
    throw new Error(`Lexeme ${record.lexeme.id} (${record.lexeme.pos}) has no ${key} row`);
  }
  // Only the declared fields, so extra row columns (lexemeId, ...) never leak into the API.
  const fields: readonly string[] = GRAMMAR_FIELDS[key];
  const values = row as unknown as Record<string, unknown>;
  return Object.fromEntries(fields.map((field) => [field, values[field]])) as LexemeHeader[K];
}

/**
 * The sense as the API shows it; `patch` (the user's correction of this
 * sense, if any) replaces its translations and note.
 */
export function toSense(row: SenseRecord, patch?: SensePatch): Sense {
  if ((row.prepLexemeId === null) !== (row.prepCase === null) || (row.prepLexemeId !== null && row.prepLemma === null)) {
    throw new Error(`Sense ${row.id} has an incomplete preposition`);
  }
  return {
    id: row.id,
    order: row.order,
    translations: [...(patch?.translations ?? row.translations)],
    note: patch && patch.note !== undefined ? patch.note : row.note,
    reflexive: row.reflexive,
    preposition:
      row.prepLexemeId !== null && row.prepCase !== null && row.prepLemma !== null
        ? { lexemeId: row.prepLexemeId, word: row.prepLemma, case: row.prepCase }
        : null,
    auxiliary: row.auxOverride,
    exampleDe: row.exampleDe,
    exampleEs: row.exampleEs,
    private: row.ownerUserId !== null,
  };
}

/** Grammar objects with the patched fields of the user's override over them. */
function patchGrammar(header: LexemeHeader, patch: OverridePatch): LexemeHeader {
  const patched = { ...header };
  for (const key of PATCH_GRAMMAR_KEYS) {
    const fields = patch[key];
    if (fields && patched[key]) (patched as Record<string, unknown>)[key] = { ...patched[key], ...fields };
  }
  return patched;
}

/**
 * The lexeme without senses. With `patch` (the override of the user asking,
 * specs/correcciones.md) its grammar fields apply and `overridden` is true.
 */
export function toLexemeHeader(record: LexemeRecord, patch?: OverridePatch | null): LexemeHeader {
  const header: LexemeHeader = {
    id: record.lexeme.id,
    lemma: record.lexeme.lemma,
    pos: record.lexeme.pos,
    noun: grammarOf(record, "noun"),
    verb: grammarOf(record, "verb"),
    adjective: grammarOf(record, "adjective"),
    preposition: grammarOf(record, "preposition"),
    conjunction: grammarOf(record, "conjunction"),
    overridden: false,
  };
  return patch ? { ...patchGrammar(header, patch), overridden: true } : header;
}

/** Full lexeme with its senses sorted by `order`. */
export function toLexeme(
  record: LexemeRecord,
  senses: readonly SenseRecord[],
  patch?: OverridePatch | null,
): Lexeme {
  const { overridden, ...header } = toLexemeHeader(record, patch);
  const sorted = [...senses].sort((a, b) => a.order - b.order);
  return { ...header, senses: sorted.map((sense) => toSense(sense, patch?.senses?.[sense.id])), overridden };
}

export function toCollectionItem(item: {
  collectionId: string;
  addedAt: Date;
  lexeme: LexemeRecord;
  sense: SenseRecord;
  /** The override of the user asking for this lexeme, if any. */
  patch?: OverridePatch | null;
}): CollectionItem {
  return {
    collectionId: item.collectionId,
    addedAt: item.addedAt.toISOString(),
    lexeme: toLexemeHeader(item.lexeme, item.patch),
    sense: toSense(item.sense, item.patch?.senses?.[item.sense.id]),
  };
}
