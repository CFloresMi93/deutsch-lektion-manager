import { db, runInTransaction } from "../lib/client";
import { words } from "../db/models/words";
import { nouns } from "../db/models/words_categories/nouns";
import { verbs } from "../db/models/words_categories/verbs";
import { adjetives } from "../db/models/words_categories/adjetives";
import { conjuntions } from "../db/models/words_categories/conjuntions";
import { prepositions } from "../db/models/words_categories/prepositions";
import { AppError } from "../lib/appError";

class WordsError extends AppError { }

//#region 
type WordInsert = typeof words.$inferInsert
type CompleteWordInsert = WordInsert & {
    data: typeof nouns.$inferInsert |
    typeof verbs.$inferInsert |
    typeof adjetives.$inferInsert |
    typeof conjuntions.$inferInsert |
    typeof prepositions.$inferInsert
}

type WordType = WordInsert["type"]

//#endregion

class WordsService {
    async insert(data: CompleteWordInsert | CompleteWordInsert[]) {

        const insertion = await runInTransaction(async () => {
            const rows = await db.insert(words)
                .values(
                    Array.isArray(data) ? data : [data]
                )
                .returning()

            const convertDataArray = Array.isArray(data) ? data : [data]
            const wordsDic = new Map<WordType, any[]>()

            rows.forEach(record => {
                const wordData =
                    convertDataArray.find(item => item.word === record.word && item.meaning === record.meaning)

                if (wordData) {
                    const insertionObject = { ...wordData.data, id: record.id }

                    const existingItems = wordsDic.get(wordData.type) ?? []
                    wordsDic.set(wordData.type, [...existingItems, [insertionObject]])
                }
            })

            for (const [key, values] of wordsDic) {

                if (!values || values.length === 0)
                    continue

                switch (key) {
                    case 'noun':
                        await db.insert(nouns).values(values as typeof nouns.$inferInsert[])
                        break
                    case 'verb':
                        await db.insert(verbs).values(values as typeof verbs.$inferInsert[])
                        break
                    case 'adjective':
                        await db.insert(adjetives).values(values as typeof adjetives.$inferInsert[])
                        break
                    case "adverb":
                        continue
                    case "preposition":
                        await db.insert(prepositions).values(values as typeof prepositions.$inferInsert[])
                        break
                    case "conjunction":
                        await db.insert(conjuntions).values(values as typeof conjuntions.$inferInsert[])
                        break
                    case "unknown":
                        continue
                }
            }
        })

    }
}

export const wordsService = new WordsService()