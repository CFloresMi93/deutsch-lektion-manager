// Test helpers: seed the v2 fixture vocabulary and create collections with senses.
import { db } from "../../src/lib/client";
import { collections, collectionItems } from "../../src/db/models/collections";
import { lexemesService, type LexemeInput } from "../../src/services/lexemes.service";
import { SEED_LEXEMES, type SeedLexeme } from "../fixtures/lexemes";

/** Fixture entry -> service input (optional fields filled, preposition by lemma). */
export function toLexemeInput(entry: SeedLexeme): LexemeInput {
  return {
    lemma: entry.lemma,
    pos: entry.pos,
    noun: entry.noun ?? null,
    verb: entry.verb ?? null,
    adjective: entry.adjective ?? null,
    preposition: entry.preposition ?? null,
    conjunction: entry.conjunction ?? null,
    senses: entry.senses.map((sense) => ({
      translations: sense.translations,
      note: sense.note ?? null,
      reflexive: sense.reflexive ?? "none",
      preposition: sense.preposition ? { word: sense.preposition.lemma, case: sense.preposition.case } : null,
      auxiliary: sense.auxiliary ?? null,
      exampleDe: sense.exampleDe ?? null,
      exampleEs: sense.exampleEs ?? null,
    })),
  };
}

/**
 * Saves the fixture lexemes with the lexeme service (already stored ones are reused).
 * Returns the sense ids keyed by `SeedSense.key` and the lexeme ids keyed by `<lemma>`
 * (the last one wins for homographs).
 */
export async function seedLexemes(entries: SeedLexeme[] = SEED_LEXEMES) {
  const senseIds = new Map<string, string>();
  const lexemeIds = new Map<string, string>();
  const saved = await lexemesService.saveMany(entries.map(toLexemeInput));
  entries.forEach((entry, i) => {
    const result = saved[i]!;
    lexemeIds.set(entry.lemma, result.lexemeId);
    entry.senses.forEach((sense, j) => senseIds.set(sense.key, result.senseIds[j]!));
  });
  return { senseIds, lexemeIds };
}

/** Creates a collection owned by `userId` holding the given sense ids (in that order). */
export async function createCollection(
  userId: string,
  name: string,
  senseIds: string[] = [],
  description: string | null = null,
) {
  const [collection] = await db.insert(collections).values({ userId, name, description }).returning();
  if (!collection) throw new Error("test collection not created");
  await addSensesToCollection(collection.id, senseIds);
  return collection;
}

/**
 * Adds senses to an existing collection, one millisecond apart so `addedAt`
 * keeps the given order (tests that are not about the add-items route).
 */
export async function addSensesToCollection(collectionId: string, senseIds: string[]) {
  const start = Date.now();
  if (senseIds.length) {
    await db.insert(collectionItems).values(
      senseIds.map((senseId, i) => ({ collectionId, senseId, addedAt: new Date(start + i) })),
    ).onConflictDoNothing();
  }
}
