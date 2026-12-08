/**
 * Saves lexemes without duplicates (specs/modelo-datos.md, specs/enriquecimiento.md
 * "Guardado sin duplicar"): a lexeme is reused by (lemma, pos, signature) and only its
 * new senses are appended after the existing ones, all in one transaction. Inputs are
 * checked against the model invariants first (AC-MODELO-04), so an incoherent entry
 * fails with a clear AppError instead of a database CHECK violation.
 */
import { and, eq, isNull, max } from "drizzle-orm";
import { db, runInTransaction } from "../lib/client";
import { AppError, HTTP_STATUS } from "../lib/appError";
import { normalizeText, searchKey } from "../lib/text";
import { signatureOf } from "../lib/lexeme-signature";
import {
  adjectiveForms,
  conjunctionInfo,
  lexemes,
  nounForms,
  prepositionInfo,
  verbForms,
} from "../db/models/lexemes";
import { senses } from "../db/models/senses";
import {
  MAX_TRANSLATIONS,
  type GovernedCase,
  type LexemeDraft,
  type PronounType,
  type SenseDraft,
  type ValidationContext,
  type WordOrder,
} from "../ai/validate/lexeme";

/** A lexeme to save: a validated draft plus the grammar of the closed classes it may carry. */
export interface LexemeInput extends LexemeDraft {
  preposition?: { governedCase: GovernedCase; contractions: Record<string, string> } | null;
  conjunction?: { wordOrder: WordOrder } | null;
  /** Only part of the signature (no grammar table). */
  pronoun?: { type: PronounType } | null;
}

export interface SavedLexeme {
  lexemeId: string;
  /** False when an existing lexeme with the same (lemma, pos, signature) was reused. */
  created: boolean;
  /** Id of the stored sense for each input sense, in input order (reused or appended). */
  senseIds: string[];
}

export class LexemeError extends AppError {}

/** Grammar objects of the input and the pos each one belongs to (data, not branches). */
const GRAMMAR_POS = {
  noun: "noun",
  verb: "verb",
  adjective: "adjective",
  preposition: "preposition",
  conjunction: "conjunction",
  pronoun: "pronoun",
} as const;

const grammarOf = (input: LexemeInput, key: keyof typeof GRAMMAR_POS) => input[key] ?? null;

export { signatureOf };

/** Model invariants that the database also enforces; returns one readable message per violation. */
export function lexemeInvariantErrors(input: LexemeInput): string[] {
  const errors: string[] = [];
  for (const [key, pos] of Object.entries(GRAMMAR_POS) as [keyof typeof GRAMMAR_POS, string][]) {
    if (grammarOf(input, key) !== null && input.pos !== pos) errors.push(`${key}: only allowed for pos ${pos}`);
  }
  const noun = input.noun;
  if (noun) {
    if (noun.gender === null && noun.number !== "plural") {
      errors.push(`noun.gender: required when number is ${noun.number}`);
    }
    if (noun.plural === null && noun.number !== "singular") {
      errors.push(`noun.plural: required when number is ${noun.number}`);
    }
  }
  if (input.senses.length === 0) errors.push("senses: at least one sense is required");
  input.senses.forEach((sense, i) => {
    const count = sense.translations.length;
    if (count < 1 || count > MAX_TRANSLATIONS) errors.push(`senses[${i}].translations: 1 to ${MAX_TRANSLATIONS} translations`);
    const preposition = sense.preposition;
    if (preposition && (!preposition.word || !preposition.case)) {
      errors.push(`senses[${i}].preposition: needs both the preposition and its case`);
    }
  });
  return errors;
}

function assertInvariants(input: LexemeInput): void {
  const errors = lexemeInvariantErrors(input);
  if (errors.length) {
    throw new LexemeError(
      `Invalid lexeme «${input.lemma}»: ${errors.join("; ")}`,
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      "INVALID_LEXEME",
    );
  }
}

interface StoredSense {
  id: string;
  translations: string[];
  reflexive: string;
  prepLexemeId: string | null;
  prepCase: string | null;
}

class LexemesService {
  /** Saves one lexeme in a transaction (a savepoint when called inside another one). */
  async save(input: LexemeInput): Promise<SavedLexeme> {
    const [saved] = await this.saveMany([input]);
    return saved!;
  }

  /** Saves several lexemes in one transaction; all invariants are checked before writing. */
  async saveMany(inputs: readonly LexemeInput[]): Promise<SavedLexeme[]> {
    inputs.forEach(assertInvariants);
    return runInTransaction(async () => {
      const saved: SavedLexeme[] = [];
      for (const input of inputs) saved.push(await this.saveOne(input));
      return saved;
    });
  }

  /** Context for validateLexeme: the stored prepositions a sense may govern. */
  async validationContext(): Promise<ValidationContext> {
    const rows = await db.select({ lemma: lexemes.lemma }).from(lexemes).where(eq(lexemes.pos, "preposition"));
    return { prepositions: new Set(rows.map((row) => row.lemma.toLowerCase())) };
  }

  private async saveOne(input: LexemeInput): Promise<SavedLexeme> {
    const lemma = input.lemma.trim();
    const signature = signatureOf(input);
    const [existing] = await db
      .select({ id: lexemes.id })
      .from(lexemes)
      .where(and(eq(lexemes.lemma, lemma), eq(lexemes.pos, input.pos), eq(lexemes.signature, signature)));

    const lexemeId = existing?.id ?? (await this.insertLexeme(input, lemma, signature));
    const stored: StoredSense[] = existing ? await this.globalSensesOf(lexemeId) : [];
    let nextOrder = existing ? await this.nextOrder(lexemeId) : 0;

    const senseIds: string[] = [];
    for (const sense of input.senses) {
      const prepLexemeId = sense.preposition ? await this.prepositionId(sense.preposition.word) : null;
      const prepCase = sense.preposition?.case ?? null;
      const match = stored.find((s) => sameUse(s, sense, prepLexemeId, prepCase) && sharesTranslation(s, sense));
      if (match) {
        senseIds.push(match.id);
        continue;
      }
      const row = await this.insertSense(lexemeId, nextOrder++, sense, prepLexemeId, null);
      stored.push(row);
      senseIds.push(row.id);
    }
    return { lexemeId, created: !existing, senseIds };
  }

  /**
   * Adds senses only `ownerUserId` sees (specs/correcciones.md) after every
   * sense of the lexeme. Returns their ids in input order.
   */
  async addPrivateSenses(lexemeId: string, ownerUserId: string, drafts: readonly SenseDraft[]): Promise<string[]> {
    return runInTransaction(async () => {
      let nextOrder = await this.nextOrder(lexemeId);
      const ids: string[] = [];
      for (const sense of drafts) {
        const prepLexemeId = sense.preposition ? await this.prepositionId(sense.preposition.word) : null;
        ids.push((await this.insertSense(lexemeId, nextOrder++, sense, prepLexemeId, ownerUserId)).id);
      }
      return ids;
    });
  }

  private async insertSense(
    lexemeId: string,
    order: number,
    sense: SenseDraft,
    prepLexemeId: string | null,
    ownerUserId: string | null,
  ) {
    const [row] = await db
      .insert(senses)
      .values({
        lexemeId,
        order,
        translations: sense.translations,
        note: sense.note,
        reflexive: sense.reflexive,
        prepLexemeId,
        prepCase: sense.preposition?.case ?? null,
        auxOverride: sense.auxiliary,
        exampleDe: sense.exampleDe,
        exampleEs: sense.exampleEs,
        ownerUserId,
      })
      .returning();
    return row!;
  }

  private async insertLexeme(input: LexemeInput, lemma: string, signature: string): Promise<string> {
    const [lexeme] = await db.insert(lexemes).values({ lemma, pos: input.pos, signature }).returning({ id: lexemes.id });
    const lexemeId = lexeme!.id;
    if (input.noun) await db.insert(nounForms).values({ lexemeId, ...input.noun });
    if (input.verb) await db.insert(verbForms).values({ lexemeId, ...input.verb });
    if (input.adjective) await db.insert(adjectiveForms).values({ lexemeId, ...input.adjective });
    if (input.preposition) await db.insert(prepositionInfo).values({ lexemeId, ...input.preposition });
    if (input.conjunction) await db.insert(conjunctionInfo).values({ lexemeId, ...input.conjunction });
    return lexemeId;
  }

  private globalSensesOf(lexemeId: string): Promise<StoredSense[]> {
    return db
      .select({
        id: senses.id,
        translations: senses.translations,
        reflexive: senses.reflexive,
        prepLexemeId: senses.prepLexemeId,
        prepCase: senses.prepCase,
      })
      .from(senses)
      .where(and(eq(senses.lexemeId, lexemeId), isNull(senses.ownerUserId)))
      .orderBy(senses.order);
  }

  /** Order after every sense of the lexeme, private ones included. */
  private async nextOrder(lexemeId: string): Promise<number> {
    const [row] = await db.select({ last: max(senses.order) }).from(senses).where(eq(senses.lexemeId, lexemeId));
    return row?.last === null || row?.last === undefined ? 0 : row.last + 1;
  }

  /** Lexeme id of the preposition a sense governs; it must already be stored. */
  private async prepositionId(word: string): Promise<string> {
    const [row] = await db
      .select({ id: lexemes.id })
      .from(lexemes)
      .where(and(eq(lexemes.lemmaSearch, searchKey(word)), eq(lexemes.pos, "preposition")));
    if (!row) {
      throw new LexemeError(`Unknown preposition «${word}»`, HTTP_STATUS.UNPROCESSABLE_ENTITY, "UNKNOWN_PREPOSITION");
    }
    return row.id;
  }
}

/** Same use = same reflexive and same governed preposition and case. */
function sameUse(stored: StoredSense, sense: SenseDraft, prepLexemeId: string | null, prepCase: string | null): boolean {
  return stored.reflexive === sense.reflexive && stored.prepLexemeId === prepLexemeId && stored.prepCase === prepCase;
}

export function sharesTranslation(stored: { translations: readonly string[] }, sense: { translations: readonly string[] }): boolean {
  const known = new Set(stored.translations.map(normalizeText));
  return sense.translations.some((t) => known.has(normalizeText(t)));
}

export const lexemesService = new LexemesService();
