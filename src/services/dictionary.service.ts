/**
 * Dictionary reads (specs/diccionario-colecciones.md): search by lemma or
 * translation, and one lexeme by id. Never calls the AI.
 */
import { and, asc, desc, eq, exists, or, sql, type SQL } from "drizzle-orm";
import { AppError, HTTP_STATUS } from "../lib/appError";
import { db, runInTransaction } from "../lib/client";
import { escapeLike, searchKey } from "../lib/text";
import { lexemes } from "../db/models/lexemes";
import { senses } from "../db/models/senses";
import { findLexemes, visibleTo } from "./lexeme-records";
import type { Lexeme } from "./lexeme.mapper";

class DictionaryError extends AppError {}

export const SEARCH_LIMIT = 20;

/** `translations_search` joins one key per translation with this separator (search_keys in drizzle/0009). */
const KEY_SEPARATOR = " | ";

/** Senses of the current lexeme row, visible to `userId`, whose translations match `condition`. */
const visibleSenseMatching = (userId: string, condition: SQL) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(senses)
      .where(and(eq(senses.lexemeId, lexemes.id), visibleTo(userId), condition)),
  );

class DictionaryService {
  /**
   * GET /words/search: up to 20 lexemes whose lemma or visible translations
   * match `q` (normalized with `searchKey`). Exact matches first, then
   * prefixes, then the ones containing `q` or similar to it (pg_trgm).
   */
  async search(userId: string, q: string): Promise<Lexeme[]> {
    const key = searchKey(q);
    if (key.length === 0) return [];
    const escaped = escapeLike(key);
    const sep = escapeLike(KEY_SEPARATOR);
    // Wrapped in separators, so every translation key is " | key | "
    const translationKeys = sql`(${KEY_SEPARATOR} || ${senses.translationsSearch} || ${KEY_SEPARATOR})`;

    const exact = or(
      eq(lexemes.lemmaSearch, key),
      visibleSenseMatching(userId, sql`${translationKeys} like ${`%${sep}${escaped}${sep}%`}`),
    )!;
    const prefix = or(
      sql`${lexemes.lemmaSearch} like ${`${escaped}%`}`,
      visibleSenseMatching(userId, sql`${translationKeys} like ${`%${sep}${escaped}%`}`),
    )!;
    const similar = or(
      sql`${lexemes.lemmaSearch} like ${`%${escaped}%`}`,
      sql`${lexemes.lemmaSearch} % ${key}`,
      visibleSenseMatching(
        userId,
        or(sql`${senses.translationsSearch} like ${`%${escaped}%`}`, sql`${key} <% ${senses.translationsSearch}`)!,
      ),
    )!;

    const rank = sql<number>`case when ${exact} then 0 when ${prefix} then 1 else 2 end`;

    return await runInTransaction(async () => {
      const rows = await db
        .select({ id: lexemes.id })
        .from(lexemes)
        // A lexeme is only found if the user can see at least one of its senses
        .where(and(or(exact, prefix, similar), visibleSenseMatching(userId, sql`true`)))
        .orderBy(asc(rank), desc(sql`similarity(${lexemes.lemmaSearch}, ${key})`), asc(lexemes.lemma), asc(lexemes.id))
        .limit(SEARCH_LIMIT);
      return await findLexemes(userId, rows.map((row) => row.id));
    });
  }

  /** GET /lexemes/:id: the lexeme with the senses `userId` can see; 404 NOT_FOUND if it does not exist. */
  async getLexeme(userId: string, id: string): Promise<Lexeme> {
    const [lexeme] = await runInTransaction(() => findLexemes(userId, [id]));
    if (!lexeme) throw new DictionaryError("Lexeme not found", HTTP_STATUS.NOT_FOUND, "NOT_FOUND");
    return lexeme;
  }
}

export const dictionaryService = new DictionaryService();
