import { db, runInTransaction } from "../lib/client";
import { words, meanings } from "../db/models/words";
import { collectionWords } from "../db/models/collections";
import { nouns } from "../db/models/words_categories/nouns";
import { verbs } from "../db/models/words_categories/verbs";
import { adjectives } from "../db/models/words_categories/adjectives";
import { conjunctions } from "../db/models/words_categories/conjunctions";
import { prepositions } from "../db/models/words_categories/prepositions";
import { AppError } from "../lib/appError";
import { inArray, eq, ilike, sql, or, and, desc } from "drizzle-orm";

class WordsError extends AppError {}

//#region
type WordInsert = typeof words.$inferInsert;
type MeaningInsert = typeof meanings.$inferInsert;
type CompleteWordInsert = WordInsert & {
  meanings: string[];
  data:
    | typeof nouns.$inferInsert
    | typeof verbs.$inferInsert
    | typeof adjectives.$inferInsert
    | typeof conjunctions.$inferInsert
    | typeof prepositions.$inferInsert;
};

type WordType = WordInsert["type"];

//#endregion

class WordsService {
  async insert(data: CompleteWordInsert | CompleteWordInsert[]) {
    const rows = await this.insertRaw(data);
    const rowsId = rows.map((r) => r.id);
    return this.getCompleteWordsByIds(rowsId);
  }

  async insertRaw(data: CompleteWordInsert | CompleteWordInsert[]) {
    return await runInTransaction(async () => {
      const convertDataArray = Array.isArray(data) ? data : [data];
      const wordsDic = new Map<WordType, any[]>();
      const meaningInserts: Array<{ wordId: string; meanings: string[] }> = [];

      const wordKey = (word: string, type: string) => `${word}::${type}`;

      const wordInserts: WordInsert[] = convertDataArray.map((item) => ({
        word: item.word,
        type: item.type,
      }));

      // Words that already exist (same word + type) are silently skipped
      // instead of throwing a unique-constraint error — this happens
      // whenever the AI resolves the query to a word that was already
      // ingested through a different search term (e.g. a Spanish query
      // resolving to a German word already stored from a prior lookup).
      const insertedRows = await db
        .insert(words)
        .values(wordInserts)
        .onConflictDoNothing({ target: [words.word, words.type] })
        .returning();

      const insertedByKey = new Map(
        insertedRows.map((r) => [wordKey(r.word, r.type), r]),
      );

      const skippedPairs = convertDataArray.filter(
        (item) => !insertedByKey.has(wordKey(item.word!, item.type!)),
      );

      const existingRows = skippedPairs.length
        ? await db.query.words.findMany({
            where: (words, { or, and, eq }) =>
              or(
                ...skippedPairs.map((p) =>
                  and(eq(words.word, p.word!), eq(words.type, p.type!)),
                ),
              ),
          })
        : [];

      const existingByKey = new Map(
        existingRows.map((r) => [wordKey(r.word, r.type), r]),
      );

      const rows = convertDataArray.map(
        (item) =>
          insertedByKey.get(wordKey(item.word!, item.type!)) ??
          existingByKey.get(wordKey(item.word!, item.type!))!,
      );

      // Only seed meanings/category data for words we actually just
      // inserted — a pre-existing word keeps its own data untouched.
      rows.forEach((record, index) => {
        const wordData = convertDataArray[index];
        const isNewlyInserted = insertedByKey.has(
          wordKey(record.word, record.type),
        );
        if (wordData && isNewlyInserted) {
          meaningInserts.push({
            wordId: record.id,
            meanings: wordData.meanings,
          });

          // Prepare category data
          const insertionObject = { ...wordData.data, id: record.id };
          const existingItems = wordsDic.get(wordData.type) ?? [];
          wordsDic.set(wordData.type, [...existingItems, insertionObject]);
        }
      });

      // Insert meanings
      for (const meaningsData of meaningInserts) {
        const meaningValues = meaningsData.meanings.map((meaning, index) => ({
          wordId: meaningsData.wordId,
          meaning,
          order: index,
        }));
        await db.insert(meanings).values(meaningValues);
      }

      // Insert category-specific data
      for (const [key, values] of wordsDic) {
        if (!values || values.length === 0) continue;

        switch (key) {
          case "noun":
            await db
              .insert(nouns)
              .values(values as (typeof nouns.$inferInsert)[]);
            break;
          case "verb":
            await db
              .insert(verbs)
              .values(values as (typeof verbs.$inferInsert)[]);
            break;
          case "adjective":
            await db
              .insert(adjectives)
              .values(values as (typeof adjectives.$inferInsert)[]);
            break;
          case "preposition":
            await db
              .insert(prepositions)
              .values(values as (typeof prepositions.$inferInsert)[]);
            break;
          case "conjunction":
            await db
              .insert(conjunctions)
              .values(values as (typeof conjunctions.$inferInsert)[]);
            break;
          default:
            continue;
        }
      }

      return rows;
    });
  }

  async getCompleteWordsByIds(ids: string[]) {
    const completeWords = await db.query.words.findMany({
      where: (words, { inArray }) => inArray(words.id, ids),
      with: {
        meanings: {
          orderBy: (meanings) => meanings.order,
        },
        nouns: true,
        verbs: {
          with: {
            verbPrepositions: {
              with: {
                prepositions: true,
                prepositionWord: {
                  with: {
                    meanings: {
                      orderBy: (meanings) => meanings.order,
                    },
                  },
                },
              },
            },
          },
        },
        adjectives: true,
        prepositions: true,
        conjunctions: true,
      },
    });

    return this.buildResponse(completeWords);
  }

  private buildResponse(completeWords: any[]) {
    const response = {
      nouns: new Array(),
      verbs: new Array(),
      adjectives: new Array(),
      adverbs: new Array(),
      prepositions: new Array(),
      conjunctions: new Array(),
      pronouns: new Array(),
      articles: new Array(),
      prefixes: new Array(),
      unknown: new Array(),
    };

    completeWords.forEach((element) => {
      const { id, word, type } = element;
      const meaningsList = element.meanings.map((m: any) => m.meaning);

      switch (element.type) {
        case "noun":
          if (element.nouns) {
            const { id: _id, ...nounData } = element.nouns;
            response.nouns.push({ id, word, meanings: meaningsList, ...nounData });
          }
          break;
        case "verb":
          if (element.verbs) {
            const { id: _id, verbPrepositions: rawVerbPrepositions, ...verbData } =
              element.verbs;
            const verbPrepositions = (rawVerbPrepositions ?? []).map(
              (vp: any) => ({
                verbId: vp.verbId,
                prepositionId: vp.prepositionId,
                word: vp.prepositionWord?.word,
                governedCase: vp.prepositions?.governedCase,
                fixedCase: vp.fixedCase,
                meaning: vp.meaning,
                // The preposition's own meaning, independent of the verb
                // (e.g. "mit" -> "con"): its most frequent stored meaning
                originalMeaning: vp.prepositionWord?.meanings?.[0]?.meaning ?? null,
              }),
            );
            response.verbs.push({
              id,
              word,
              meanings: meaningsList,
              ...verbData,
              verbPrepositions,
            });
          }
          break;
        case "adjective":
          if (element.adjectives) {
            const { id: _id, ...adjectiveData } = element.adjectives;
            response.adjectives.push({
              id,
              word,
              meanings: meaningsList,
              ...adjectiveData,
            });
          }
          break;
        case "adverb":
          response.adverbs.push({ id, word, meanings: meaningsList });
          break;
        case "preposition":
          if (element.prepositions) {
            const { id: _id, ...prepositionData } = element.prepositions;
            response.prepositions.push({
              id,
              word,
              meanings: meaningsList,
              ...prepositionData,
            });
          }
          break;
        case "conjunction":
          if (element.conjunctions) {
            const { id: _id, ...conjunctionData } = element.conjunctions;
            response.conjunctions.push({
              id,
              word,
              meanings: meaningsList,
              ...conjunctionData,
            });
          }
          break;
        case "pronoun":
          response.pronouns.push({ id, word, meanings: meaningsList });
          break;
        case "article":
          response.articles.push({ id, word, meanings: meaningsList });
          break;
        case "prefix":
          response.prefixes.push({ id, word, meanings: meaningsList });
          break;
        case "unknown":
          response.unknown.push({ id, word, meanings: meaningsList });
          break;
      }
    });

    return response;
  }

  async getWordOrMeaning(query: string, limit: number = 10) {
    const cleanQuery = query.trim();

    if (!cleanQuery || cleanQuery.length < 2) return [];

    const searchPattern = `${cleanQuery}%`;
    const containsPattern = `%${cleanQuery}%`;

    const results = await db
      .select({
        id: words.id,
        word: words.word,
        type: words.type,
        relevance: sql<number>`
        CASE
          WHEN ${words.word} ILIKE ${searchPattern} THEN 3
          WHEN ${words.word} ILIKE ${containsPattern} THEN 1
          ELSE 0
        END
      `.as("relevance"),
      })
      .from(words)
      .where(ilike(words.word, containsPattern))
      .orderBy((t) => [
        desc(t.relevance),
        sql`LENGTH(${words.word}) ASC`,
      ])
      .limit(limit);

    // Fetch meanings for each word
    const wordsWithMeanings = await Promise.all(
      results.map(async (w) => {
        const wordMeanings = await db
          .select()
          .from(meanings)
          .where(eq(meanings.wordId, w.id))
          .orderBy(meanings.order);
        return {
          ...w,
          meanings: wordMeanings.map((m) => m.meaning),
        };
      }),
    );

    return wordsWithMeanings;
  }

  async getWordByExact(word: string) {
    const cleanWord = word.trim().toLowerCase();

    if (!cleanWord) return this.buildResponse([]);

    // A word may be searched by its German form or by any of its Spanish
    // meanings, so match on either side before deciding the DB already
    // covers it (and skipping the AI call entirely).
    const matches = await db
      .selectDistinct({ id: words.id })
      .from(words)
      .leftJoin(meanings, eq(meanings.wordId, words.id))
      .where(or(ilike(words.word, cleanWord), ilike(meanings.meaning, cleanWord)));

    if (matches.length === 0) return this.buildResponse([]);

    return this.getCompleteWordsByIds(matches.map((m) => m.id));
  }

  async getWordsByCollections(collectionsIds: string[]) {
    if (!collectionsIds || collectionsIds.length === 0) {
      return this.buildResponse([]);
    }

    const rows = await db
      .selectDistinct({ wordId: collectionWords.wordId })
      .from(collectionWords)
      .where(inArray(collectionWords.collectionId, collectionsIds));

    if (rows.length === 0) return this.buildResponse([]);

    return this.getCompleteWordsByIds(rows.map((r) => r.wordId));
  }
}

export const wordsService = new WordsService();
