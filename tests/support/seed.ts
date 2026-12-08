// Test helpers: seed the fixture vocabulary and create collections with words.
import { db } from "../../src/lib/client";
import { collections, collectionWords } from "../../src/db/models/collections";
import { verbPrepositions } from "../../src/db/models/words_categories/verbs";
import { wordsService } from "../../src/services/words.service";
import { SEED_VERB_PREPOSITIONS, SEED_WORDS, type SeedWord } from "../fixtures/words";

/**
 * Inserts the words (through the real words service, so category tables are
 * filled the same way as in production) plus their fixed verb prepositions.
 * Returns the word ids keyed by German word.
 */
export async function seedWords(
  words: SeedWord[] = SEED_WORDS,
  verbPreps: ReadonlyArray<(typeof SEED_VERB_PREPOSITIONS)[number]> = SEED_VERB_PREPOSITIONS,
) {
  const rows = await wordsService.insertRaw(words);
  const ids = new Map<string, string>(rows.map((r) => [r.word, r.id]));

  const prepRows = verbPreps
    .filter((vp) => ids.has(vp.verb) && ids.has(vp.preposition))
    .map((vp) => ({
      verbId: ids.get(vp.verb)!,
      prepositionId: ids.get(vp.preposition)!,
      fixedCase: vp.fixedCase,
      meaning: vp.meaning,
    }));
  if (prepRows.length) await db.insert(verbPrepositions).values(prepRows);

  return ids;
}

/** Creates a collection owned by `userId` holding the given word ids. */
export async function createCollection(
  userId: string,
  name: string,
  wordIds: string[] = [],
  description: string | null = null,
) {
  const [collection] = await db.insert(collections).values({ userId, name, description }).returning();
  if (!collection) throw new Error("test collection not created");
  await addWordsToCollection(collection.id, wordIds);
  return collection;
}

/** Links word ids to an existing collection (the v1 add-word route is retired). */
export async function addWordsToCollection(collectionId: string, wordIds: string[]) {
  if (wordIds.length) {
    await db.insert(collectionWords).values(wordIds.map((wordId) => ({ collectionId, wordId })));
  }
}
