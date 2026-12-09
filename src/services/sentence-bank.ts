// Database access of the sentence bank (`sentences`, `sentence_senses`,
// specs/frases.md): counts per sense, the total, the senses to write sentences
// for (with what the prompt and the validation need), saving, serving, replacing
// and cleaning up sentences.
import { and, asc, count, eq, exists, gt, inArray, not, sql, type SQL } from "drizzle-orm";
import { collectionItems } from "../db/models/collections";
import { lexemes } from "../db/models/lexemes";
import { senses } from "../db/models/senses";
import { sentenceSenses, sentences } from "../db/models/sentences";
import type { SentencePromptSense } from "../ai/prompts/sentences";
import type { RequestedSense, SentenceSlot, ValidSentence } from "../ai/validate/sentence";
import { db } from "../lib/client";
import type { LexemeHeader } from "./lexeme.mapper";
import { toLexemeHeader } from "./lexeme.mapper";
import { findLexemeRecords, prepLexemeJoin, senseRecordColumns, toSenseRecord } from "./lexeme-records";

/** A sense to write sentences for: what the prompt shows and what the validation checks. */
export interface SentenceRequest {
  senseId: string;
  prompt: SentencePromptSense;
  requested: RequestedSense;
}

/** A sentence of the bank in the API shape (specs/api-v2.md «Sentence»). */
export interface StoredSentence extends ValidSentence {
  id: string;
}

/** A sentence with how many times it has been served (rotation). */
export interface ServedSentence extends StoredSentence {
  servedCount: number;
}

/** Endings of a declined adjective (schnell -> schnelle, schnellen, schneller...). */
const ADJECTIVE_ENDINGS = ["e", "en", "er", "es", "em"] as const;

/** Inflected forms that count as the word appearing in a sentence (besides the lemma). */
function wordForms(header: LexemeHeader): string[] {
  const adjective = header.adjective;
  if (!adjective) return [];
  const bases = [header.lemma, adjective.comparative, adjective.superlative].filter((form): form is string => !!form);
  if (!adjective.declinable) return bases;
  return bases.flatMap((base) => {
    const endings = base.endsWith("e") ? ["n", "r", "s", "m"] : ADJECTIVE_ENDINGS;
    return [base, ...endings.map((ending) => base + ending)];
  });
}

/** Grammar object shown to the prompt (the one of the lexeme's pos), or null. */
const grammarOf = (header: LexemeHeader): Record<string, unknown> | null =>
  header.verb ?? header.noun ?? header.adjective ?? null;

class SentenceBank {
  /** Sentences using each of `senseIds` (0 when it has none). */
  async countBySense(senseIds: readonly string[]): Promise<Map<string, number>> {
    const counts = new Map(senseIds.map((id) => [id, 0]));
    if (senseIds.length === 0) return counts;
    const rows = await db
      .select({ senseId: sentenceSenses.senseId, n: count() })
      .from(sentenceSenses)
      .where(inArray(sentenceSenses.senseId, [...senseIds]))
      .groupBy(sentenceSenses.senseId);
    for (const row of rows) counts.set(row.senseId, row.n);
    return counts;
  }

  /** Sentences in the bank. */
  async total(): Promise<number> {
    const [row] = await db.select({ n: count() }).from(sentences);
    return row?.n ?? 0;
  }

  /** The existing senses among `senseIds`, in that order, with `count` sentences asked for each. */
  async requests(senseIds: readonly string[], missing: ReadonlyMap<string, number>): Promise<SentenceRequest[]> {
    if (senseIds.length === 0) return [];
    const rows = await db
      .select({ ...senseRecordColumns, lemma: lexemes.lemma, pos: lexemes.pos })
      .from(senses)
      .innerJoin(lexemes, eq(lexemes.id, senses.lexemeId))
      .leftJoin(...prepLexemeJoin)
      .where(inArray(senses.id, [...senseIds]));
    const records = await findLexemeRecords([...new Set(rows.map((row) => row.sense.lexemeId))]);
    const byId = new Map(rows.map((row) => [row.sense.id, row]));

    return senseIds.flatMap((senseId) => {
      const row = byId.get(senseId);
      const record = row && records.get(row.sense.lexemeId);
      if (!row || !record) return [];
      const sense = toSenseRecord(row);
      const header = toLexemeHeader(record);
      return [
        {
          senseId,
          prompt: {
            senseId,
            lemma: header.lemma,
            pos: header.pos,
            translations: sense.translations,
            note: sense.note,
            reflexive: sense.reflexive,
            preposition: sense.prepLemma && sense.prepCase ? { word: sense.prepLemma, case: sense.prepCase } : null,
            grammar: grammarOf(header),
            count: missing.get(senseId) ?? 0,
          },
          requested: { senseId, pos: header.pos, lemma: header.lemma, forms: wordForms(header) },
        },
      ];
    });
  }

  /** Distinct senses of the given collections, in the order they were added. */
  async collectionSenseIds(collectionIds: readonly string[]): Promise<string[]> {
    if (collectionIds.length === 0) return [];
    const rows = await db
      .select({ senseId: collectionItems.senseId })
      .from(collectionItems)
      .where(inArray(collectionItems.collectionId, [...collectionIds]))
      .orderBy(asc(collectionItems.addedAt), asc(collectionItems.senseId));
    return [...new Set(rows.map((row) => row.senseId))];
  }

  /** Sentences using any of `senseIds` (each once), oldest first, with all their senses. */
  async findBySenses(senseIds: readonly string[]): Promise<ServedSentence[]> {
    if (senseIds.length === 0) return [];
    const uses = exists(
      db
        .select({ one: sql`1` })
        .from(sentenceSenses)
        .where(and(eq(sentenceSenses.sentenceId, sentences.id), inArray(sentenceSenses.senseId, [...senseIds]))),
    );
    return await this.find(uses);
  }

  /** The given sentences that still exist and were served more than `servedOver` times. */
  async findServedOver(sentenceIds: readonly string[], servedOver: number): Promise<ServedSentence[]> {
    if (sentenceIds.length === 0) return [];
    return await this.find(and(inArray(sentences.id, [...sentenceIds]), gt(sentences.servedCount, servedOver)));
  }

  private async find(where: SQL | undefined): Promise<ServedSentence[]> {
    const rows = await db
      .select({
        id: sentences.id,
        de: sentences.de,
        es: sentences.es,
        template: sentences.template,
        accepted: sentences.accepted,
        slots: sentences.slots,
        servedCount: sentences.servedCount,
        senseIds: sql<string[]>`(select array_agg(${sentenceSenses.senseId} order by ${sentenceSenses.senseId}) from ${sentenceSenses} where ${sentenceSenses.sentenceId} = ${sentences.id})`,
      })
      .from(sentences)
      .where(where)
      .orderBy(asc(sentences.createdAt), asc(sentences.id));
    return rows.map((row) => ({ ...row, slots: row.slots as SentenceSlot[], senseIds: row.senseIds ?? [] }));
  }

  /** Adds 1 to `served_count` of each sentence; returns the new counts. */
  async markServed(sentenceIds: readonly string[]): Promise<Map<string, number>> {
    if (sentenceIds.length === 0) return new Map();
    const rows = await db
      .update(sentences)
      .set({ servedCount: sql`${sentences.servedCount} + 1` })
      .where(inArray(sentences.id, [...sentenceIds]))
      .returning({ id: sentences.id, servedCount: sentences.servedCount });
    return new Map(rows.map((row) => [row.id, row.servedCount]));
  }

  /** The Spanish text and accepted answers of a sentence, or undefined when it does not exist. */
  async findForReview(sentenceId: string): Promise<{ es: string; accepted: string[] } | undefined> {
    const [row] = await db
      .select({ es: sentences.es, accepted: sentences.accepted })
      .from(sentences)
      .where(eq(sentences.id, sentenceId));
    return row;
  }

  /** Appends `answer` to the accepted answers while there are fewer than `max`; true when added. */
  async addAccepted(sentenceId: string, answer: string, max: number): Promise<boolean> {
    const rows = await db
      .update(sentences)
      .set({ accepted: sql`array_append(${sentences.accepted}, ${answer})` })
      .where(and(eq(sentences.id, sentenceId), sql`cardinality(${sentences.accepted}) < ${max}`))
      .returning({ id: sentences.id });
    return rows.length > 0;
  }

  /** Deletes a sentence (its sense links go with it). */
  async remove(sentenceId: string): Promise<void> {
    await db.delete(sentences).where(eq(sentences.id, sentenceId));
  }

  /** Deletes the sentences none of whose senses is in a collection; returns how many. */
  async removeOrphans(): Promise<number> {
    const inACollection = exists(
      db
        .select({ one: sql`1` })
        .from(sentenceSenses)
        .innerJoin(collectionItems, eq(collectionItems.senseId, sentenceSenses.senseId))
        .where(eq(sentenceSenses.sentenceId, sentences.id)),
    );
    const removed = await db
      .delete(sentences)
      .where(not(inACollection))
      .returning({ id: sentences.id });
    return removed.length;
  }

  /** Saves a validated sentence and links it to its senses. */
  async insert(sentence: ValidSentence): Promise<string> {
    const [row] = await db
      .insert(sentences)
      .values({
        de: sentence.de,
        es: sentence.es,
        template: sentence.template,
        slots: sentence.slots,
        accepted: sentence.accepted,
      })
      .returning({ id: sentences.id });
    const id = row!.id;
    await db.insert(sentenceSenses).values(sentence.senseIds.map((senseId) => ({ sentenceId: id, senseId })));
    return id;
  }
}

export const sentenceBank = new SentenceBank();
