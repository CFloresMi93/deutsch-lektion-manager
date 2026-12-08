import { AppError, HTTP_STATUS } from "../lib/appError";
import { db, runInTransaction } from "../lib/client";
import {
  collections,
  collectionItems,
  userCollectionSaved,
} from "../db/models/collections";
import { users } from "../db/models/users";
import {
  adjectiveForms,
  conjunctionInfo,
  lexemes,
  nounForms,
  prepositionInfo,
  verbForms,
} from "../db/models/lexemes";
import { senses } from "../db/models/senses";
import { toCollectionItem } from "./lexeme.mapper";
import { eq, and, ilike, ne, or, desc, asc, count, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

class CollectionError extends AppError {}

//#region Types
type CollectionInsert = typeof collections.$inferInsert;
//#endregion

/** Number of items (senses) of each collection: `wordCount` everywhere (AC-DICC-09). */
const wordCount = sql<number>`(select count(*) from ${collectionItems} where ${collectionItems.collectionId} = ${collections.id})`.mapWith(Number);

/** The lexeme a sense's preposition points to (only its lemma is read). */
const prepLexemes = alias(lexemes, "prep_lexemes");

const notFound = () =>
  new CollectionError("Collection not found", HTTP_STATUS.NOT_FOUND, "COLLECTION_NOT_FOUND");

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

  /**
   * Collections in the API shape (specs/api-v2.md `Collection`) matching `where`,
   * seen by `userId` (`owner`), with their author's name and item count.
   */
  private async findCollections(userId: string, where: SQL | undefined, savedBy?: string) {
    const base = db
      .select({
        id: collections.id,
        name: collections.name,
        description: collections.description,
        userId: collections.userId,
        createdAt: collections.createdAt,
        wordCount,
        authorName: users.name,
      })
      .from(collections)
      .innerJoin(users, eq(users.id, collections.userId))
      .$dynamic();

    const query = savedBy
      ? base.innerJoin(
          userCollectionSaved,
          and(eq(userCollectionSaved.collectionId, collections.id), eq(userCollectionSaved.userId, savedBy)),
        )
      : base;

    const rows = await query.where(where).orderBy(asc(collections.createdAt), asc(collections.id));
    return rows.map(({ authorName, ...row }) => ({ ...row, owner: row.userId === userId, authorName }));
  }

  /** Items of a collection, oldest first, each with its lexeme (no senses) and sense. */
  private async findItems(collectionId: string) {
    const rows = await db
      .select({
        collectionId: collectionItems.collectionId,
        addedAt: collectionItems.addedAt,
        lexeme: lexemes,
        noun: nounForms,
        verb: verbForms,
        adjective: adjectiveForms,
        preposition: prepositionInfo,
        conjunction: conjunctionInfo,
        sense: senses,
        prepLemma: prepLexemes.lemma,
      })
      .from(collectionItems)
      .innerJoin(senses, eq(senses.id, collectionItems.senseId))
      .innerJoin(lexemes, eq(lexemes.id, senses.lexemeId))
      .leftJoin(nounForms, eq(nounForms.lexemeId, lexemes.id))
      .leftJoin(verbForms, eq(verbForms.lexemeId, lexemes.id))
      .leftJoin(adjectiveForms, eq(adjectiveForms.lexemeId, lexemes.id))
      .leftJoin(prepositionInfo, eq(prepositionInfo.lexemeId, lexemes.id))
      .leftJoin(conjunctionInfo, eq(conjunctionInfo.lexemeId, lexemes.id))
      .leftJoin(prepLexemes, eq(prepLexemes.id, senses.prepLexemeId))
      .where(eq(collectionItems.collectionId, collectionId))
      .orderBy(asc(collectionItems.addedAt), asc(collectionItems.senseId));

    return rows.map(({ collectionId, addedAt, sense, prepLemma, ...lexeme }) =>
      toCollectionItem({ collectionId, addedAt, lexeme, sense: { ...sense, prepLemma } }),
    );
  }

  /** GET /collections/:id: any authenticated user can read any collection. */
  async getById(userId: string, collectionId: string) {
    return await runInTransaction(async () => {
      const [collection] = await this.findCollections(userId, eq(collections.id, collectionId));
      if (!collection) throw notFound();
      return { collection, items: await this.findItems(collectionId) };
    });
  }

  /** Own collections (owner: true), then the saved ones (owner: false). */
  async getByUserId(userId: string) {
    return await runInTransaction(async () => [
      ...(await this.findCollections(userId, eq(collections.userId, userId))),
      ...(await this.findCollections(userId, undefined, userId)),
    ]);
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
          wordCount,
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
      const [collection] = await this.findCollections(userId, eq(collections.id, collectionId));
      if (!collection) throw notFound();

      if (collection.owner)
        throw new CollectionError(
          "You cannot save your own collection",
          HTTP_STATUS.BAD_REQUEST,
          "OWN_COLLECTION",
        );

      await db
        .insert(userCollectionSaved)
        .values({ userId, collectionId })
        .onConflictDoNothing();

      return collection;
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
