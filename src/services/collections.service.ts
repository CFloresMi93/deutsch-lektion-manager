import { AppError, HTTP_STATUS } from "../lib/appError";
import { db, runInTransaction } from "../lib/client";
import {
  collections,
  collectionWords,
  userCollectionSaved,
} from "../db/models/collections";
import { users } from "../db/models/users";
import { eq, and, ilike, inArray, ne, or, desc, asc, count, sql } from "drizzle-orm";

class CollectionError extends AppError {}

//#region Types
type CollectionInsert = typeof collections.$inferInsert;
//#endregion

class CollectionsService {
  async insert(data: CollectionInsert) {
    const [row] = await db.insert(collections).values(data).returning();

    if (!row)
      throw new CollectionError(
        "Collection cannot be inserted",
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        "COLLECTION_NOT_INSERTED",
      );

    return row;
  }

  async getById(userId: string, collectionId: string) {
    const collection = await db.query.collections.findFirst({
      where: eq(collections.id, collectionId),
      with: {
        collectionWords: {
          with: {
            word: {
              columns: {
                id: true,
                word: true,
              },
              with: {
                meanings: {
                  columns: {
                    meaning: true,
                  },
                  orderBy: (meanings) => meanings.order,
                },
              },
            },
          },
        },
      },
    });

    if (!collection) {
      throw new CollectionError(
        "Collection not found",
        HTTP_STATUS.NOT_FOUND,
        "COLLECTION_NOT_FOUND",
      );
    }

    const words = collection.collectionWords.map((cw) => ({
      id: cw.word.id,
      word: cw.word.word,
      meanings: cw.word.meanings.map((m) => m.meaning),
    }));
    const isOwner = collection.userId === userId;
    const { id, name, description, createdAt, userId : newUserId } = collection;

    return {
      id,
      userId: newUserId,
      name,
      description,
      words,
      createdAt,
      owner: isOwner,
    };
  }

  async getByUserId(userId: string) {
    const allCollections = await runInTransaction(async () => {
      const userCollectionsData = await db.query.collections.findMany({
        where: eq(collections.userId, userId),
        with: {
          collectionWords: true,
        },
      });

      const favCollectionsObject = await db.query.userCollectionSaved.findMany({
        where: eq(userCollectionSaved.userId, userId),
        with: {
          collections: {
            with: {
              collectionWords: true,
            },
          },
        },
      });

      // Author names in one query (the collections -> users relation joins on
      // the wrong column, so it is not used here).
      const authorIds = [
        ...new Set([userId, ...favCollectionsObject.map((item) => item.collections.userId)]),
      ];
      const authors = await db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(inArray(users.id, authorIds));
      const authorNames = new Map(authors.map((a) => [a.id, a.name]));
      const authorName = (id: string) => authorNames.get(id) ?? "";

      return [
        ...userCollectionsData.map((c) => ({
          ...c,
          wordCount: c.collectionWords.length,
          owner: true,
          authorName: authorName(c.userId),
        })),
        ...favCollectionsObject.map((item) => ({
          ...item.collections,
          wordCount: item.collections.collectionWords.length,
          owner: false,
          authorName: authorName(item.collections.userId),
        })),
      ];
    });

    return allCollections;
  }

  async updateById(
    userId: string,
    collectionId: string,
    data: Partial<Pick<CollectionInsert, "name" | "description">>,
  ) {
    // Scoped to the owner so one user can't edit another user's collection
    const [row] = await db
      .update(collections)
      .set(data)
      .where(
        and(eq(collections.id, collectionId), eq(collections.userId, userId)),
      )
      .returning();

    if (!row)
      throw new CollectionError(
        "Collection cannot be updated",
        HTTP_STATUS.NOT_FOUND,
        "COLLECTION_NOT_UPDATED",
      );

    return row;
  }

  async deleteById(userId: string, collectionId: string) {
    // Scoped to the owner so one user can't delete another user's collection
    const [row] = await db
      .delete(collections)
      .where(
        and(eq(collections.id, collectionId), eq(collections.userId, userId)),
      )
      .returning();

    if (!row)
      throw new CollectionError(
        "Collection cannot be removed",
        HTTP_STATUS.NOT_FOUND,
        "COLLECTION_NOT_REMOVE",
      );

    return row;
  }

  /**
   * Collections of other users (saved ones included), newest first, filtered by
   * `q` on name or description (case-insensitive, contains) and paged.
   * `total` counts every match, not just the page.
   */
  async getCommunity(
    userId: string,
    options: { q?: string; limit: number; offset: number },
  ) {
    const q = options.q?.trim();
    const pattern = q ? `%${escapeLike(q)}%` : undefined;
    const where = and(
      ne(collections.userId, userId),
      pattern
        ? or(ilike(collections.name, pattern), ilike(collections.description, pattern))
        : undefined,
    );

    return await runInTransaction(async () => {
      const [totalRow] = await db.select({ total: count() }).from(collections).where(where);

      const items = await db
        .select({
          id: collections.id,
          name: collections.name,
          description: collections.description,
          createdAt: collections.createdAt,
          authorName: users.name,
          wordCount: sql<number>`(select count(*) from ${collectionWords} where ${collectionWords.collectionId} = ${collections.id})`.mapWith(Number),
          saved: sql<boolean>`exists (select 1 from ${userCollectionSaved} where ${userCollectionSaved.collectionId} = ${collections.id} and ${userCollectionSaved.userId} = ${userId})`.mapWith((v: unknown) => v === true || v === "t"),
        })
        .from(collections)
        .innerJoin(users, eq(users.id, collections.userId))
        .where(where)
        .orderBy(desc(collections.createdAt), asc(collections.id))
        .limit(options.limit)
        .offset(options.offset);

      return { items, total: Number(totalRow?.total ?? 0) };
    });
  }

  /**
   * Links another user's collection to `userId`. Idempotent: saving it again
   * keeps a single row. Returns the collection in the GET /collections item
   * shape (owner: false).
   */
  async addToMyFavourites(userId: string, collectionId: string) {
    return await runInTransaction(async () => {
      const collection = await db.query.collections.findFirst({
        where: eq(collections.id, collectionId),
        with: { collectionWords: true },
      });

      if (!collection)
        throw new CollectionError(
          "Collection not found",
          HTTP_STATUS.NOT_FOUND,
          "COLLECTION_NOT_FOUND",
        );

      if (collection.userId === userId)
        throw new CollectionError(
          "You cannot save your own collection",
          HTTP_STATUS.BAD_REQUEST,
          "OWN_COLLECTION",
        );

      await db
        .insert(userCollectionSaved)
        .values({ userId, collectionId })
        .onConflictDoNothing();

      const [author] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, collection.userId));

      return {
        ...collection,
        wordCount: collection.collectionWords.length,
        owner: false,
        authorName: author?.name ?? "",
      };
    });
  }

  /** Removes the saved link only; the collection and its words stay. */
  async removeFromMyFavourites(userId: string, collectionId: string) {
    const [row] = await db
      .delete(userCollectionSaved)
      .where(
        and(
          eq(userCollectionSaved.userId, userId),
          eq(userCollectionSaved.collectionId, collectionId),
        ),
      )
      .returning();

    if (!row)
      throw new CollectionError(
        "Saved collection not found",
        HTTP_STATUS.NOT_FOUND,
        "SAVED_COLLECTION_NOT_FOUND",
      );

    return row;
  }
}

export const collectionsService = new CollectionsService();

/** Escapes LIKE wildcards so `q` is matched literally. */
function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
