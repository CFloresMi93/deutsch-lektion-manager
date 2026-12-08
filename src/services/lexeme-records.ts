/**
 * Reads lexemes and senses from the database as the row records the mapper
 * (`lexeme.mapper.ts`) turns into the API shapes. Shared by every route that
 * returns a `Lexeme` or a `CollectionItem`.
 */
import { and, asc, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../lib/client";
import {
  adjectiveForms,
  conjunctionInfo,
  lexemes,
  nounForms,
  prepositionInfo,
  verbForms,
} from "../db/models/lexemes";
import { senses } from "../db/models/senses";
import { userOverrides } from "../db/models/overrides";
import type { OverridePatch } from "./override-patch";
import { toLexeme, type Lexeme, type LexemeRecord, type SenseRecord } from "./lexeme.mapper";

/** The lexeme a sense's preposition points to (only its lemma is read). */
const prepLexemes = alias(lexemes, "prep_lexemes");

/** Senses a user can see: the global ones and their own private ones. */
export const visibleTo = (userId: string): SQL =>
  or(isNull(senses.ownerUserId), eq(senses.ownerUserId, userId))!;

/** Columns of a sense record (the sense plus the lemma of its preposition). */
export const senseRecordColumns = { sense: senses, prepLemma: prepLexemes.lemma };

/** Join that fills `prepLemma` in a select using `senseRecordColumns`. */
export const prepLexemeJoin = [prepLexemes, eq(prepLexemes.id, senses.prepLexemeId)] as const;

/** Flattens a `senseRecordColumns` row into a `SenseRecord` (keeps `lexemeId`). */
export const toSenseRecord = (row: { sense: typeof senses.$inferSelect; prepLemma: string | null }) => ({
  ...row.sense,
  prepLemma: row.prepLemma,
});

/** Lexeme records (lexeme + its grammar rows) by id. Unknown ids are absent from the map. */
export async function findLexemeRecords(ids: readonly string[]): Promise<Map<string, LexemeRecord>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      lexeme: lexemes,
      noun: nounForms,
      verb: verbForms,
      adjective: adjectiveForms,
      preposition: prepositionInfo,
      conjunction: conjunctionInfo,
    })
    .from(lexemes)
    .leftJoin(nounForms, eq(nounForms.lexemeId, lexemes.id))
    .leftJoin(verbForms, eq(verbForms.lexemeId, lexemes.id))
    .leftJoin(adjectiveForms, eq(adjectiveForms.lexemeId, lexemes.id))
    .leftJoin(prepositionInfo, eq(prepositionInfo.lexemeId, lexemes.id))
    .leftJoin(conjunctionInfo, eq(conjunctionInfo.lexemeId, lexemes.id))
    .where(inArray(lexemes.id, [...ids]));
  return new Map(rows.map((row) => [row.lexeme.id, row]));
}

/** The overrides of `userId` on these lexemes, by lexeme id (specs/correcciones.md). */
export async function findOverrides(userId: string, lexemeIds: readonly string[]): Promise<Map<string, OverridePatch>> {
  if (lexemeIds.length === 0) return new Map();
  const rows = await db
    .select({ lexemeId: userOverrides.lexemeId, patch: userOverrides.patch })
    .from(userOverrides)
    .where(and(eq(userOverrides.userId, userId), inArray(userOverrides.lexemeId, [...lexemeIds])));
  return new Map(rows.map((row) => [row.lexemeId, row.patch]));
}

/**
 * Full lexemes (specs/api-v2.md `Lexeme`) with the senses `userId` can see
 * and their override applied, in the order of `ids`. Unknown ids are skipped.
 */
export async function findLexemes(userId: string, ids: readonly string[]): Promise<Lexeme[]> {
  if (ids.length === 0) return [];
  const records = await findLexemeRecords(ids);
  const overrides = await findOverrides(userId, ids);
  const senseRows = await db
    .select(senseRecordColumns)
    .from(senses)
    .leftJoin(...prepLexemeJoin)
    .where(and(inArray(senses.lexemeId, [...ids]), visibleTo(userId)))
    .orderBy(asc(senses.order));

  const sensesByLexeme = new Map<string, SenseRecord[]>();
  for (const row of senseRows) {
    const record = toSenseRecord(row);
    const list = sensesByLexeme.get(record.lexemeId) ?? [];
    list.push(record);
    sensesByLexeme.set(record.lexemeId, list);
  }

  return ids.flatMap((id) => {
    const record = records.get(id);
    return record ? [toLexeme(record, sensesByLexeme.get(id) ?? [], overrides.get(id))] : [];
  });
}
