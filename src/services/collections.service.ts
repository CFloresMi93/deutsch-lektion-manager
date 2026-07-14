import { AppError, HTTP_STATUS } from "../lib/appError";
import { db, runInTransaction } from "../lib/client";
import { collections, collectionWords, userCollectionSaved } from "../db/models/collections";
import { eq } from "drizzle-orm";

class CollectionError extends AppError { }

//#region Types
type CollectionInsert = typeof collections.$inferInsert
//#endregion

class CollectionsService {
    async insert(data: CollectionInsert) {
        const [row] = await db.insert(collections)
            .values(data)
            .returning()

        if (!row)
            throw new CollectionError("Collection cannot be inserted", HTTP_STATUS.SERVICE_UNAVAILABLE, "COLLECTION_NOT_INSERTED")

        return row
    }

    async getByUserId(userId: string) {

        const allCollections = await runInTransaction(async () => {
            const userCollections = await db.select()
                .from(collections)
                .where(
                    eq(collections.userId, userId)
                )

            const favCollectionsObject = await db.query.userCollectionSaved.findMany({
                where: eq(userCollectionSaved.userId, userId),
                with: {
                    collections: true
                }
            })

            const favCollections = favCollectionsObject.map(item => item.collections)

            return [...userCollections, ...favCollections]
        })

        return allCollections
    }

    async deleteById(collectionId: string) {
        const [row] = await db.delete(collections)
            .where(
                eq(collections.id, collectionId)
            )
            .returning()

        if (!row)
            throw new CollectionError("Collection cannot be removed", HTTP_STATUS.SERVICE_UNAVAILABLE, "COLLECTION_NOT_REMOVE")

        return row
    }

    async associateWordToCollection(collectionId: string, wordId: string | string[]) {
        const row = await db.insert(collectionWords)
            .values(
                Array.isArray(wordId) ? wordId.map(id => ({ collectionId, wordId: id })) : [{ collectionId, wordId }]
            )
            .returning()

        if (!row || row.length === 0)
            throw new CollectionError("Word/s not associated to collection", HTTP_STATUS.SERVICE_UNAVAILABLE, "WORDS_NOT_ASSCOAITED_COLLECTION")

        return row
    }
}

export const collectionsService = new CollectionsService()