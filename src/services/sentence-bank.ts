// Database access of the sentence bank (`sentences`, `sentence_senses`,
// specs/frases.md): counts per sense, the total, the senses to write sentences
// for (with what the prompt and the validation need) and saving a valid sentence.
import { count, eq, inArray } from "drizzle-orm";
import { lexemes } from "../db/models/lexemes";
import { senses } from "../db/models/senses";
import { sentenceSenses, sentences } from "../db/models/sentences";
import type { SentencePromptSense } from "../ai/prompts/sentences";
import type { RequestedSense, ValidSentence } from "../ai/validate/sentence";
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
