import { db, runInTransaction } from "../lib/client";
import { words } from "../db/models/words";
import { nouns } from "../db/models/words_categories/nouns";
import { verbs } from "../db/models/words_categories/verbs";
import { adjetives } from "../db/models/words_categories/adjetives";
import { conjuntions } from "../db/models/words_categories/conjuntions";
import { prepositions } from "../db/models/words_categories/prepositions";
import { AppError } from "../lib/appError";
import { inArray, eq, ilike, sql, or, desc } from "drizzle-orm";

class WordsError extends AppError {}

//#region
type WordInsert = typeof words.$inferInsert;
type CompleteWordInsert = WordInsert & {
  data:
    | typeof nouns.$inferInsert
    | typeof verbs.$inferInsert
    | typeof adjetives.$inferInsert
    | typeof conjuntions.$inferInsert
    | typeof prepositions.$inferInsert;
};

type WordType = WordInsert["type"];

//#endregion

class WordsService {
  async insert(data: CompleteWordInsert | CompleteWordInsert[]) {
    const insertion = await runInTransaction(async () => {
      const rows = await db
        .insert(words)
        .values(Array.isArray(data) ? data : [data])
        .returning();

      const convertDataArray = Array.isArray(data) ? data : [data];
      const wordsDic = new Map<WordType, any[]>();

      rows.forEach((record) => {
        const wordData = convertDataArray.find(
          (item) =>
            item.word === record.word && item.meaning === record.meaning,
        );

        if (wordData) {
          const insertionObject = { ...wordData.data, id: record.id };

          const existingItems = wordsDic.get(wordData.type) ?? [];
          wordsDic.set(wordData.type, [...existingItems, [insertionObject]]);
        }
      });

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
          case "adjetive":
            await db
              .insert(adjetives)
              .values(values as (typeof adjetives.$inferInsert)[]);
            break;
          case "preposition":
            await db
              .insert(prepositions)
              .values(values as (typeof prepositions.$inferInsert)[]);
            break;
          case "conjunction":
            await db
              .insert(conjuntions)
              .values(values as (typeof conjuntions.$inferInsert)[]);
            break;
          default:
            continue;
        }
      }

      return rows;
    });

    const rowsId = insertion.map((i) => i.id);
    const completeWords = await db.query.words.findMany({
      where: (words, { inArray }) => inArray(words.id, rowsId),
      with: {
        nouns: true,
        verbs: true,
        adjetives: true,
        prepositions: true,
        conjuntions: true,
      },
    });

    const response = {
      nouns: new Array(),
      verbs: new Array(),
      adjetives: new Array(),
      prepositions: new Array(),
      conjuntions: new Array(),
      adverbs: new Array(),
      pronouns: new Array(),
      unknown: new Array(),
    };

    completeWords.forEach((element) => {
      const { id, word, meaning, type } = element;

      switch (element.type) {
        case "noun":
          const { nouns } = element;
          response.nouns.push({ word, meaning, ...nouns });
          break;
        case "verb":
          const { verbs } = element;
          response.verbs.push({ word, meaning, ...verbs });
          break;
        case "adjetive":
          const { adjetives } = element;
          response.adjetives.push({ word, meaning, ...adjetives });
          break;
        case "adverb":
          response.adverbs.push({ word, meaning });
          break;
        case "preposition":
          const { prepositions } = element;
          response.prepositions.push({ word, meaning, ...prepositions });
          break;
        case "conjunction":
          const { conjuntions } = element;
          response.conjuntions.push({ word, meaning, ...conjuntions });
          break;
        case "pronoun":
          response.pronouns.push({ word, meaning });
          break;
        case "unknown":
          response.unknown.push({ word, meaning });
          break;
      }
    });

    return response;
  }

  async getWordOrMeaning(query: string, limit: number = 10) {
    const cleanQuery = query.trim();

    if (!cleanQuery || cleanQuery.length < 2) return [];

    const searchPattern = `${cleanQuery}%`;
    const containsPattern = `${cleanQuery}%`;

    const results = await db
      .select({
        id: words.id,
        word: words.word,
        meaning: words.meaning,
        type: words.type,
        // Puntuación de relevancia para ordenar (prioriza si empieza por el texto exacto)
        relevance: sql<number>`
        CASE 
          WHEN ${words.word} ILIKE ${searchPattern} THEN 3
          WHEN ${words.meaning} ILIKE ${searchPattern} THEN 2
          WHEN ${words.word} ILIKE ${containsPattern} THEN 1
          ELSE 0
        END
      `.as("relevance"),
      })
      .from(words)
      .where(
        or(
          ilike(words.word, containsPattern),
          ilike(words.meaning, containsPattern),
        ),
      )
      .orderBy((t) => [
        desc(t.relevance),
        sql`LENGTH(${words.word}) ASC`, // Prioriza palabras más cortas
      ])
      .limit(limit);

    return results;
  }
}

export const wordsService = new WordsService();
