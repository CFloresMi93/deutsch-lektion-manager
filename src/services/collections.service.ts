import { AppError, HTTP_STATUS } from "../lib/appError";
import { db, runInTransaction } from "../lib/client";
import {
  collections,
  collectionItems,
  userCollectionSaved,
} from "../db/models/collections";
import { users } from "../db/models/users";
import { senses } from "../db/models/senses";
import { lexemes } from "../db/models/lexemes";
import { toCollectionItem } from "./lexeme.mapper";
import { findLexemeRecords, findOverrides, prepLexemeJoin, senseRecordColumns, toSenseRecord, visibleTo } from "./lexeme-records";
import { onSensesAdded } from "./sense-hooks";
import { escapeLike } from "../lib/text";
import { eq, and, ilike, ne, or, desc, asc, count, inArray, sql, type SQL } from "drizzle-orm";

class CollectionError extends AppError {}

//#region Types
type CollectionInsert = typeof collections.$inferInsert;
//#endregion

/** Number of items (senses) of each collection: `wordCount` everywhere (AC-DICC-09). */
const wordCount = sql<number>`(select count(*) from ${collectionItems} where ${collectionItems.collectionId} = ${collections.id})`.mapWith(Number);

const notFound = () =>
  new CollectionError("Collection not found", HTTP_STATUS.NOT_FOUND, "COLLECTION_NOT_FOUND");

/** Someone else's (or a missing) collection on an item delete: same answer as DELETE /collections/:id. */
const notRemovable = () =>
  new CollectionError("Collection cannot be removed", HTTP_STATUS.NOT_FOUND, "COLLECTION_NOT_REMOVE");

const ownedBy = (userId: string, collectionId: string) =>
  and(eq(collections.id, collectionId), eq(collections.userId, userId));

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

  /**
   * Items matching `where`, oldest first, each with its lexeme (no senses) and
   * sense, with the override of `userId` (the user asking) applied.
   */
  private async findItems(userId: string, where: SQL | undefined) {
    const rows = await db
      .select({
        collectionId: collectionItems.collectionId,
        addedAt: collectionItems.addedAt,
        ...senseRecordColumns,
      })
      .from(collectionItems)
      .innerJoin(senses, eq(senses.id, collectionItems.senseId))
      .leftJoin(...prepLexemeJoin)
      .where(where)
      .orderBy(asc(collectionItems.addedAt), asc(collectionItems.senseId));

    const lexemeIds = [...new Set(rows.map((row) => row.sense.lexemeId))];
    const records = await findLexemeRecords(lexemeIds);
    const overrides = await findOverrides(userId, lexemeIds);
    return rows.map(({ collectionId, addedAt, ...senseRow }) => {
      const sense = toSenseRecord(senseRow);
      const patch = overrides.get(sense.lexemeId);
      return toCollectionItem({ collectionId, addedAt, lexeme: records.get(sense.lexemeId)!, sense, patch });
    });
  }

  /** GET /collections/:id: any authenticated user can read any collection. */
  async getById(userId: string, collectionId: string) {
    return await runInTransaction(async () => {
      const [collection] = await this.findCollections(userId, eq(collections.id, collectionId));
      if (!collection) throw notFound();
      return { collection, items: await this.findItems(userId, eq(collectionItems.collectionId, collectionId)) };
    });
  }

  /**
   * GET /collections/items: the items of several collections (any user can
   * read them), grouped by collection in the order of `collectionIds`, then by
   * `addedAt`. Unknown ids are ignored.
   */
  async getItems(userId: string, collectionIds: string[]) {
    const items = await this.findItems(userId, inArray(collectionItems.collectionId, collectionIds));
    const position = new Map(collectionIds.map((id, i) => [id, i]));
    // Array.prototype.sort is stable: the addedAt order stays inside each collection
    return items.sort((a, b) => position.get(a.collectionId)! - position.get(b.collectionId)!);
  }

  /**
   * POST /collections/:id/items: adds the senses (in the given order) to an
   * own collection and returns only the new items; senses already in it are
   * skipped. Every sense must exist and be visible to the user (global or
   * their own private one), or nothing is added (UNKNOWN_SENSE).
   */
  async addItems(userId: string, collectionId: string, senseIds: string[]) {
    return await runInTransaction(async () => {
      if (!(await this.isOwned(userId, collectionId))) throw notFound();

      const visible = await db
        .select({ id: senses.id })
        .from(senses)
        .where(
          and(inArray(senses.id, senseIds), visibleTo(userId)),
        );
      if (visible.length !== senseIds.length)
        throw new CollectionError("Unknown sense", HTTP_STATUS.BAD_REQUEST, "UNKNOWN_SENSE");

      // One millisecond apart, so addedAt keeps the request order
      const start = Date.now();
      const added = await db
        .insert(collectionItems)
        .values(senseIds.map((senseId, i) => ({ collectionId, senseId, addedAt: new Date(start + i) })))
        .onConflictDoNothing()
        .returning({ senseId: collectionItems.senseId });

      const addedIds = added.map((row) => row.senseId);
      if (addedIds.length === 0) return [];

      await onSensesAdded(addedIds);
      return await this.findItems(
        userId,
        and(eq(collectionItems.collectionId, collectionId), inArray(collectionItems.senseId, addedIds)),
      );
    });
  }

  /** Which of `senseIds` are already in some collection of the user's own. */
  async ownedSenseIds(userId: string, senseIds: readonly string[]): Promise<Set<string>> {
    if (senseIds.length === 0) return new Set();
    const rows = await db
      .selectDistinct({ senseId: collectionItems.senseId })
      .from(collectionItems)
      .innerJoin(collections, eq(collections.id, collectionItems.collectionId))
      .where(and(eq(collections.userId, userId), inArray(collectionItems.senseId, [...senseIds])));
    return new Set(rows.map((row) => row.senseId));
  }

  /** Whether the collection exists and belongs to the user. */
  async isOwned(userId: string, collectionId: string) {
    const [row] = await db.select({ id: collections.id }).from(collections).where(ownedBy(userId, collectionId));
    return row !== undefined;
  }

  /**
   * Title, description and lemmas (distinct, most recently added first, at
   * most `maxLemmas`) of an own collection; undefined when it is missing or
   * someone else's. Input of the expand prompt (specs/colecciones-ia-ampliar.md).
   */
  async findOwnedSummary(userId: string, collectionId: string, maxLemmas: number) {
    return await runInTransaction(async () => {
      const [collection] = await db
        .select({ title: collections.name, description: collections.description })
        .from(collections)
        .where(ownedBy(userId, collectionId));
      if (!collection) return undefined;

      const lastAdded = sql`max(${collectionItems.addedAt})`;
      const rows = await db
        .select({ lemma: lexemes.lemma })
        .from(collectionItems)
        .innerJoin(senses, eq(senses.id, collectionItems.senseId))
        .innerJoin(lexemes, eq(lexemes.id, senses.lexemeId))
        .where(eq(collectionItems.collectionId, collectionId))
        .groupBy(lexemes.lemma)
        .orderBy(desc(lastAdded), asc(lexemes.lemma))
        .limit(maxLemmas);
      return { ...collection, lemmas: rows.map((row) => row.lemma) };
    });
  }

  /** A new collection of the user with these senses, in order (same rules and hooks as addItems). */
  async createWithItems(userId: string, data: { name: string; description: string | null }, senseIds: string[]) {
    return await runInTransaction(async () => {
      const collection = await this.insert({ userId, ...data });
      await this.addItems(userId, collection.id, senseIds);
      return collection.id;
    });
  }

  /**
   * DELETE /collections/:id/items/:senseId: only the author; a sense that is
   * not in the collection answers 404 NOT_FOUND.
   */
  async removeItem(userId: string, collectionId: string, senseId: string) {
    return await runInTransaction(async () => {
      if (!(await this.isOwned(userId, collectionId))) throw notRemovable();

      const [row] = await db
        .delete(collectionItems)
        .where(and(eq(collectionItems.collectionId, collectionId), eq(collectionItems.senseId, senseId)))
        .returning();
      if (!row) throw new CollectionError("Item not found", HTTP_STATUS.NOT_FOUND, "NOT_FOUND");

      return { removed: true as const };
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

