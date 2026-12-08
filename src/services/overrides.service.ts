/**
 * Per-user corrections of a lexeme (specs/correcciones.md): PUT merges the
 * body into the user's patch and validates the result with the enrichment
 * validation; POST .../ai asks the AI for the corrected lexeme and turns the
 * differences into patch entries and new private senses; DELETE removes the
 * patch and the user's private senses of the lexeme that no collection uses.
 * Other users never see a correction.
 *
 * A `user_overrides` row marks the lexeme as `overridden` for its user: it is
 * kept (with an empty patch) while the user owns private senses of it.
 */
import { and, asc, eq, notExists } from "drizzle-orm";
import { AiBadResponseError, runAiFunction } from "../ai/functions";
import { overrideAiFunction, reworkedLexeme } from "../ai/override";
import { validateLexeme, type LexemeDraft, type SenseDraft } from "../ai/validate/lexeme";
import { collectionItems } from "../db/models/collections";
import { userOverrides } from "../db/models/overrides";
import { senses } from "../db/models/senses";
import { AppError, HTTP_STATUS } from "../lib/appError";
import { db, runInTransaction } from "../lib/client";
import { clock } from "../lib/clock";
import { normalizeText } from "../lib/text";
import type { OverrideAiInput, OverrideInput } from "../validators/overrides.validator";
import {
  findLexemeRecords,
  findLexemes,
  prepLexemeJoin,
  senseRecordColumns,
  toSenseRecord,
  visibleTo,
} from "./lexeme-records";
import { toLexeme, type Lexeme, type LexemeRecord, type Sense, type SenseRecord } from "./lexeme.mapper";
import { lexemesService, sharesTranslation } from "./lexemes.service";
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

/** What a reworked lexeme changes for the user: patch entries and senses to add as private. */
interface ReworkChanges {
  patch: OverridePatch;
  newSenses: SenseDraft[];
}

const prepositionKey = (preposition: { word: string; case: string } | null) =>
  preposition ? `${preposition.word.toLowerCase()}:${preposition.case}` : null;

/** Same use = same reflexive and same governed preposition and case (as `lexemesService` matches senses). */
const sameUse = (sense: Sense, draft: SenseDraft) =>
  sense.reflexive === draft.reflexive && prepositionKey(sense.preposition) === prepositionKey(draft.preposition);

/**
 * Differences between the version the user sees and the AI's corrected one:
 * the grammar of the lexeme's pos and the translations and note of the senses
 * with the same use and a translation in common go to the patch; any other
 * sense of the answer is new. Senses the answer leaves out stay as they are.
 */
function reworkChanges(current: Lexeme, reworked: LexemeDraft): ReworkChanges {
  const patch: OverridePatch = {};
  for (const key of PATCH_GRAMMAR_KEYS) {
    const fields = reworked[key];
    if (current.pos === key && fields) (patch as Record<string, unknown>)[key] = fields;
  }
  const sensePatches: Record<string, SensePatch> = {};
  const newSenses: SenseDraft[] = [];
  const matched = new Set<string>();
  for (const draft of reworked.senses) {
    const sense = current.senses.find((s) => !matched.has(s.id) && sameUse(s, draft) && sharesTranslation(s, draft));
    if (!sense) {
      newSenses.push(draft);
      continue;
    }
    matched.add(sense.id);
    sensePatches[sense.id] = { translations: [...new Set(draft.translations.map(normalizeText))], note: draft.note };
  }
  if (Object.keys(sensePatches).length > 0) patch.senses = sensePatches;
  return { patch, newSenses };
}

/** The lexeme, the senses `userId` sees and their current patch, locked for the update. */
async function loadForUpdate(userId: string, lexemeId: string) {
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
  return { record, visible, current: existing?.patch ?? {} };
}

class OverridesService {
  /** PUT /lexemes/:id/override: the lexeme as `userId` sees it after the correction. */
  async save(userId: string, lexemeId: string, input: OverrideInput): Promise<Lexeme> {
    return await runInTransaction(async () => {
      const { record, visible, current } = await loadForUpdate(userId, lexemeId);
      const merged = mergePatches(current, toPatch(input, record, visible));

      const validation = validateLexeme(
        toDraft(toLexeme(record, visible, merged)),
        await lexemesService.validationContext(),
      );
      if (!validation.ok) throw invalid(validation.errors);

      await this.storePatch(userId, lexemeId, record, visible, merged);
      return (await findLexemes(userId, [lexemeId]))[0]!;
    });
  }

  /**
   * POST /lexemes/:id/override/ai: spends `rework` (429), needs the AI (503),
   * and answers 502 when the AI gives no valid entry for the lexeme twice.
   * With no difference the lexeme comes back unchanged.
   */
  async rework(userId: string, lexemeId: string, input: OverrideAiInput): Promise<Lexeme> {
    const [before] = await findLexemes(userId, [lexemeId]);
    if (!before) throw notFound();
    const aiInput = {
      current: toDraft(before),
      comment: input.comment ?? null,
      context: await lexemesService.validationContext(),
    };
    const { value } = await runAiFunction(overrideAiFunction, aiInput, userId);
    const reworked = reworkedLexeme(value, aiInput);
    if (!reworked.ok) throw new AiBadResponseError();

    return await runInTransaction(async () => {
      const { record, visible, current } = await loadForUpdate(userId, lexemeId);
      const changes = reworkChanges(toLexeme(record, visible, current), reworked.lexeme);
      if (changes.newSenses.length > 0) await lexemesService.addPrivateSenses(lexemeId, userId, changes.newSenses);
      await this.storePatch(userId, lexemeId, record, visible, mergePatches(current, changes.patch));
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

  /**
   * Saves what `patch` changes from the global version. With nothing left the
   * row is deleted, or kept empty while the user owns private senses of the lexeme.
   */
  private async storePatch(
    userId: string,
    lexemeId: string,
    record: LexemeRecord,
    visible: readonly SenseRecord[],
    patch: OverridePatch,
  ) {
    const global = toLexeme(record, visible);
    const pruned = prunePatch(patch, {
      noun: global.noun,
      verb: global.verb,
      adjective: global.adjective,
      senses: new Map(global.senses.map((sense) => [sense.id, sense])),
    });
    const stored = pruned ?? ((await this.ownsPrivateSenses(userId, lexemeId)) ? {} : null);
    if (!stored) {
      await this.deletePatch(userId, lexemeId);
      return;
    }
    await db
      .insert(userOverrides)
      .values({ userId, lexemeId, patch: stored, updatedAt: clock.now() })
      .onConflictDoUpdate({
        target: [userOverrides.userId, userOverrides.lexemeId],
        set: { patch: stored, updatedAt: clock.now() },
      });
  }

  private async ownsPrivateSenses(userId: string, lexemeId: string): Promise<boolean> {
    const rows = await db
      .select({ id: senses.id })
      .from(senses)
      .where(and(eq(senses.lexemeId, lexemeId), eq(senses.ownerUserId, userId)))
      .limit(1);
    return rows.length > 0;
  }

  private async deletePatch(userId: string, lexemeId: string) {
    await db.delete(userOverrides).where(and(eq(userOverrides.userId, userId), eq(userOverrides.lexemeId, lexemeId)));
  }
}

export const overridesService = new OverridesService();
