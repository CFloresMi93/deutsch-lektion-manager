/**
 * POST /words/enrich (specs/enriquecimiento.md "Orden"): a declined closed-class
 * form or a stored lemma is answered from the database; otherwise Gemini describes
 * the word, every open-class entry is validated (one retry per broken entry),
 * closed-class entries are linked to their seeded lexeme and the rest is saved
 * without duplicates.
 */
import { and, eq } from "drizzle-orm";
import { AiUnavailableError } from "../ai/brake";
import { geminiClient } from "../ai/client";
import { buildEnrichRequest, buildEnrichRetryRequest } from "../ai/prompts/enrich";
import { isClosedClassEntry, parseEnrichOutput, toLexemeDraft, type EnrichEntry } from "../ai/schemas/enrich";
import { validateLexeme, type LexemeDraft, type ValidationContext } from "../ai/validate/lexeme";
import { DECLINED_FORMS, type LexemeKey } from "../db/seed/closed-classes";
import { lexemes } from "../db/models/lexemes";
import { AppError, HTTP_STATUS } from "../lib/appError";
import { db, runInTransaction } from "../lib/client";
import { logger } from "../lib/logger";
import { searchKey } from "../lib/text";
import { findLexemes } from "./lexeme-records";
import type { Lexeme } from "./lexeme.mapper";
import { lexemesService } from "./lexemes.service";

class EnrichError extends AppError {}

export interface EnrichResult {
  source: "database" | "ai";
  lexemes: Lexeme[];
}

/** What the AI answered, already validated: drafts to save and closed classes to link. */
interface AiEntries {
  drafts: LexemeDraft[];
  closed: EnrichEntry[];
}

const NO_ENTRIES: AiEntries = { drafts: [], closed: [] };

/** Declined form (dem, mich, Ihre...): exact spelling first, then lowercase. */
const declinedFormKey = (word: string): LexemeKey | undefined =>
  DECLINED_FORMS.get(word) ?? DECLINED_FORMS.get(word.toLowerCase());

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

class EnrichService {
  async enrich(userId: string, input: string, context: string | null): Promise<EnrichResult> {
    const word = input.trim();

    const stored = await this.fromDatabase(userId, word);
    if (stored.length > 0) return { source: "database", lexemes: stored };

    const entries = await this.askAi(word, context);
    const enriched = await runInTransaction(async () => {
      const linked = await this.closedClassIds(entries.closed);
      const saved = await lexemesService.saveMany(entries.drafts);
      const ids = [...new Set([...saved.map((s) => s.lexemeId), ...linked])];
      return await findLexemes(userId, ids);
    });
    if (enriched.length === 0) {
      throw new EnrichError(`No German word found for '${word}'`, HTTP_STATUS.NOT_FOUND, "WORD_NOT_FOUND");
    }
    return { source: "ai", lexemes: enriched };
  }

  /** Steps 2 and 3: the seeded lexeme of a declined form, or every lexeme with this lemma_search. */
  private async fromDatabase(userId: string, word: string): Promise<Lexeme[]> {
    const key = declinedFormKey(word);
    const condition = key
      ? and(eq(lexemes.lemma, key.lemma), eq(lexemes.pos, key.pos), eq(lexemes.signature, key.signature))
      : eq(lexemes.lemmaSearch, searchKey(word));
    return await runInTransaction(async () => {
      const rows = await db.select({ id: lexemes.id }).from(lexemes).where(condition).orderBy(lexemes.createdAt);
      const found = await findLexemes(userId, rows.map((row) => row.id));
      // A lexeme whose senses are all private to someone else does not exist for this user
      return found.filter((lexeme) => lexeme.senses.length > 0);
    });
  }

  /**
   * Step 4: one AI call, then one retry per open-class entry that fails validation.
   * No usable answer (all models failed, unparsable output) counts as no entries.
   */
  private async askAi(word: string, context: string | null): Promise<AiEntries> {
    let entries: EnrichEntry[];
    try {
      entries = parseEnrichOutput(await geminiClient.generateText("enrich", buildEnrichRequest(word, context))).entries;
    } catch (error) {
      if (error instanceof AiUnavailableError) throw error;
      logger.warn({ word, error: errorMessage(error) }, "Enrichment AI call failed");
      return NO_ENTRIES;
    }

    const validationContext = await lexemesService.validationContext();
    const closed = entries.filter(isClosedClassEntry);
    const drafts = await Promise.all(
      entries.filter((entry) => !isClosedClassEntry(entry)).map((entry) => this.validated(word, entry, validationContext)),
    );
    return { closed, drafts: drafts.filter((draft): draft is LexemeDraft => draft !== null) };
  }

  /** The validated draft of `entry`, retrying once with its errors; null when it is discarded. */
  private async validated(word: string, entry: EnrichEntry, context: ValidationContext): Promise<LexemeDraft | null> {
    const first = validateLexeme(toLexemeDraft(entry), context);
    if (first.ok) return first.lexeme;

    try {
      const text = await geminiClient.generateText("enrich", buildEnrichRetryRequest(word, entry, first.errors));
      const [retried] = parseEnrichOutput(text).entries;
      if (retried && !isClosedClassEntry(retried)) {
        const second = validateLexeme(toLexemeDraft(retried), context);
        if (second.ok) return second.lexeme;
        logger.warn({ word, lemma: entry.lemma, errors: second.errors }, "Enrichment entry discarded after retry");
        return null;
      }
      logger.warn({ word, lemma: entry.lemma }, "Enrichment retry returned no open-class entry");
    } catch (error) {
      if (error instanceof AiUnavailableError) throw error;
      logger.warn({ word, lemma: entry.lemma, error: errorMessage(error) }, "Enrichment retry failed");
    }
    return null;
  }

  /** Seeded lexemes the closed-class entries point to (the AI never creates them). */
  private async closedClassIds(entries: readonly EnrichEntry[]): Promise<string[]> {
    const ids: string[] = [];
    for (const entry of entries) {
      const rows = await db
        .select({ id: lexemes.id })
        .from(lexemes)
        .where(and(eq(lexemes.lemmaSearch, searchKey(entry.lemma)), eq(lexemes.pos, entry.pos), eq(lexemes.seeded, true)));
      if (rows.length === 0) logger.warn({ lemma: entry.lemma, pos: entry.pos }, "Closed-class entry not seeded");
      ids.push(...rows.map((row) => row.id));
    }
    return ids;
  }
}

export const enrichService = new EnrichService();
