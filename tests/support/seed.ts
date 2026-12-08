// Test helpers: seed the v2 fixture vocabulary and create collections with senses.
import { db } from "../../src/lib/client";
import { collections, collectionItems } from "../../src/db/models/collections";
import {
  adjectiveForms,
  conjunctionInfo,
  lexemes,
  nounForms,
  prepositionInfo,
  verbForms,
} from "../../src/db/models/lexemes";
import { senses } from "../../src/db/models/senses";
import { SEED_LEXEMES, type SeedLexeme } from "../fixtures/lexemes";

/** Unique-key signature of a lexeme (specs/modelo-datos.md): noun gender|plural, verb separable prefix. */
function signatureOf(entry: SeedLexeme): string {
  if (entry.noun) return `${entry.noun.gender ?? ""}|${entry.noun.plural ?? ""}`;
  if (entry.verb) return entry.verb.separablePrefix ?? "";
  return "";
}

/**
 * Inserts the lexemes with their grammar rows and senses (direct inserts until
 * the lexeme service of T028). Returns the sense ids keyed by `SeedSense.key`
 * and the lexeme ids keyed by `<lemma>` (the last one wins for homographs).
 */
export async function seedLexemes(entries: SeedLexeme[] = SEED_LEXEMES) {
  const senseIds = new Map<string, string>();
  const lexemeIds = new Map<string, string>();

  for (const entry of entries) {
    const [lexeme] = await db
      .insert(lexemes)
      .values({ lemma: entry.lemma, pos: entry.pos, signature: signatureOf(entry) })
      .returning();
    if (!lexeme) throw new Error(`test lexeme ${entry.lemma} not created`);
    const lexemeId = lexeme.id;
    lexemeIds.set(entry.lemma, lexemeId);

    if (entry.noun) await db.insert(nounForms).values({ lexemeId, ...entry.noun });
    if (entry.verb) await db.insert(verbForms).values({ lexemeId, ...entry.verb });
    if (entry.adjective) await db.insert(adjectiveForms).values({ lexemeId, ...entry.adjective });
    if (entry.preposition) await db.insert(prepositionInfo).values({ lexemeId, ...entry.preposition });
    if (entry.conjunction) await db.insert(conjunctionInfo).values({ lexemeId, ...entry.conjunction });

    for (const [order, sense] of entry.senses.entries()) {
      const prepLexemeId = sense.preposition ? lexemeIds.get(sense.preposition.lemma) : null;
      if (prepLexemeId === undefined) throw new Error(`seed the preposition ${sense.preposition?.lemma} first`);
      const [row] = await db
        .insert(senses)
        .values({
          lexemeId,
          order,
          translations: sense.translations,
          note: sense.note ?? null,
          reflexive: sense.reflexive ?? "none",
          prepLexemeId,
          prepCase: sense.preposition?.case ?? null,
          auxOverride: sense.auxiliary ?? null,
          exampleDe: sense.exampleDe ?? null,
          exampleEs: sense.exampleEs ?? null,
        })
        .returning();
      if (!row) throw new Error(`test sense ${sense.key} not created`);
      senseIds.set(sense.key, row.id);
    }
  }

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
 * keeps the given order (the v2 add-items route arrives with T031).
 */
export async function addSensesToCollection(collectionId: string, senseIds: string[]) {
  const start = Date.now();
  if (senseIds.length) {
    await db.insert(collectionItems).values(
      senseIds.map((senseId, i) => ({ collectionId, senseId, addedAt: new Date(start + i) })),
    ).onConflictDoNothing();
  }
}
