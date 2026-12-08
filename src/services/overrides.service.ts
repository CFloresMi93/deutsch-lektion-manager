/**
 * Per-user corrections of a lexeme (specs/correcciones.md): PUT merges the
 * body into the user's patch and validates the result with the enrichment
 * validation; DELETE removes the patch and the user's private senses of the
 * lexeme that no collection uses. Other users never see a correction.
 */
import { and, asc, eq, notExists } from "drizzle-orm";
import { validateLexeme, type LexemeDraft } from "../ai/validate/lexeme";
import { collectionItems } from "../db/models/collections";
import { userOverrides } from "../db/models/overrides";
import { senses } from "../db/models/senses";
import { AppError, HTTP_STATUS } from "../lib/appError";
import { db, runInTransaction } from "../lib/client";
import { clock } from "../lib/clock";
import { normalizeText } from "../lib/text";
import type { OverrideInput } from "../validators/overrides.validator";
import {
  findLexemeRecords,
  findLexemes,
  prepLexemeJoin,
  senseRecordColumns,
  toSenseRecord,
  visibleTo,
} from "./lexeme-records";
import { toLexeme, type Lexeme, type LexemeRecord, type SenseRecord } from "./lexeme.mapper";
import { lexemesService } from "./lexemes.service";
import {
  PATCH_GRAMMAR_KEYS,
  mergePatches,
  prunePatch,
  type OverridePatch,
  type SensePatch,
} from "./override-patch";

class OverrideError extends AppError {}

const notFound = () => new OverrideError("Lexeme not found", HTTP_STATUS.NOT_FOUND, "NOT_FOUND");
const invalid = (reasons: string[]) =>
  new OverrideError(`Invalid override: ${reasons.join("; ")}`, HTTP_STATUS.BAD_REQUEST, "INVALID_OVERRIDE");

/** The API lexeme as a draft of the enrichment validation. */
const toDraft = (lexeme: Lexeme): LexemeDraft => ({
  lemma: lexeme.lemma,
  pos: lexeme.pos,
  noun: lexeme.noun,
  verb: lexeme.verb,
  adjective: lexeme.adjective,
  senses: lexeme.senses.map((sense) => ({
    translations: sense.translations,
    note: sense.note,
    reflexive: sense.reflexive,
    preposition: sense.preposition && { word: sense.preposition.word, case: sense.preposition.case },
    auxiliary: sense.auxiliary,
    exampleDe: sense.exampleDe,
    exampleEs: sense.exampleEs,
  })),
});

/**
 * The request body as a patch. A grammar object the lexeme does not have, or
 * a sense the user cannot see, is rejected. Translations are normalized as the
 * enrichment stores them; an empty note removes it.
 */
function toPatch(input: OverrideInput, record: LexemeRecord, visible: readonly SenseRecord[]): OverridePatch {
  const errors: string[] = [];
  const patch: OverridePatch = {};
  for (const key of PATCH_GRAMMAR_KEYS) {
    const fields = input[key];
    if (!fields) continue;
    if (record.lexeme.pos !== key) errors.push(`${key}: the lexeme is a ${record.lexeme.pos}`);
    else (patch as Record<string, unknown>)[key] = fields;
  }
  if (input.senses) {
    const known = new Set(visible.map((sense) => sense.id));
    const sensePatches: Record<string, SensePatch> = {};
    for (const { id, translations, note } of input.senses) {
      if (!known.has(id)) {
        errors.push(`senses: unknown sense ${id}`);
        continue;
      }
      const sense: SensePatch = { ...sensePatches[id] };
      if (translations) sense.translations = [...new Set(translations.map(normalizeText))];
      if (note !== null && note !== undefined) sense.note = note.trim() === "" ? null : note.trim();
      sensePatches[id] = sense;
    }
    patch.senses = sensePatches;
  }
  if (errors.length > 0) throw invalid(errors);
  return patch;
}

class OverridesService {
  /** PUT /lexemes/:id/override: the lexeme as `userId` sees it after the correction. */
  async save(userId: string, lexemeId: string, input: OverrideInput): Promise<Lexeme> {
    return await runInTransaction(async () => {
      const record = (await findLexemeRecords([lexemeId])).get(lexemeId);
      if (!record) throw notFound();
      const visible = (
        await db
          .select(senseRecordColumns)
          .from(senses)
          .leftJoin(...prepLexemeJoin)
          .where(and(eq(senses.lexemeId, lexemeId), visibleTo(userId)))
          .orderBy(asc(senses.order))
      ).map(toSenseRecord);

      const [existing] = await db
        .select({ patch: userOverrides.patch })
        .from(userOverrides)
        .where(and(eq(userOverrides.userId, userId), eq(userOverrides.lexemeId, lexemeId)))
        .for("update");
      const merged = mergePatches(existing?.patch ?? {}, toPatch(input, record, visible));

      const validation = validateLexeme(
        toDraft(toLexeme(record, visible, merged)),
        await lexemesService.validationContext(),
      );
      if (!validation.ok) throw invalid(validation.errors);

      const global = toLexeme(record, visible);
      const patch = prunePatch(merged, {
        noun: global.noun,
        verb: global.verb,
        adjective: global.adjective,
        senses: new Map(global.senses.map((sense) => [sense.id, sense])),
      });
      if (patch) {
        await db
          .insert(userOverrides)
          .values({ userId, lexemeId, patch, updatedAt: clock.now() })
          .onConflictDoUpdate({
            target: [userOverrides.userId, userOverrides.lexemeId],
            set: { patch, updatedAt: clock.now() },
          });
      } else {
        await this.deletePatch(userId, lexemeId);
      }
      return (await findLexemes(userId, [lexemeId]))[0]!;
    });
  }

  /**
   * DELETE /lexemes/:id/override: the global version. The user's private
   * senses of this lexeme are deleted unless a collection uses them.
   */
  async remove(userId: string, lexemeId: string): Promise<Lexeme> {
    return await runInTransaction(async () => {
      if (!(await findLexemeRecords([lexemeId])).has(lexemeId)) throw notFound();
      await this.deletePatch(userId, lexemeId);
      await db
        .delete(senses)
        .where(
          and(
            eq(senses.lexemeId, lexemeId),
            eq(senses.ownerUserId, userId),
            notExists(db.select({ senseId: collectionItems.senseId }).from(collectionItems).where(eq(collectionItems.senseId, senses.id))),
          ),
        );
      return (await findLexemes(userId, [lexemeId]))[0]!;
    });
  }

  private async deletePatch(userId: string, lexemeId: string) {
    await db.delete(userOverrides).where(and(eq(userOverrides.userId, userId), eq(userOverrides.lexemeId, lexemeId)));
  }
}

export const overridesService = new OverridesService();
