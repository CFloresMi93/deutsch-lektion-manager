import { pgTable, uuid, text, timestamp, varchar, check, unique, boolean, integer, index, primaryKey } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { users } from "./users";
import { words } from "./words";

export const collections = pgTable("collections", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    description: varchar("description", {length: 255}),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
}, (t) => [
    index("idx_collection_user_maker").on(t.userId)
])

export const collectionsRelations = relations(collections, ({ one, many }) => ({
    users: one(users, {
        fields: [collections.id],
        references: [users.id]
    }),
    userCollectionSaved: many(userCollectionSaved),
    collectionWords: many(collectionWords)
}))

//#region USERS <--> COLLECTIONS

export const userCollectionSaved = pgTable("user_collections_saved", {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    collectionId: uuid("collection_id").notNull().references(() => collections.id, { onDelete: "cascade" })
}, (t) => [
    primaryKey({ columns: [t.userId, t.collectionId] })
])

export const userCollectionSavedRelations = relations(userCollectionSaved, ({ one }) => ({
    users: one(users, {
        fields: [userCollectionSaved.userId],
        references: [users.id]
    }),
    collections: one(collections, {
        fields: [userCollectionSaved.collectionId],
        references: [collections.id]
    })
}))

//#endregion

//#region COLLECTIONS <--> WORDS

export const collectionWords = pgTable("collection_words", {
    collectionId: uuid("collection_id").notNull().references(() => collections.id, { onDelete: "cascade" }),
    wordId: uuid("word_id").notNull().references(() => words.id, { onDelete: "cascade" })
}, (t) => [
    primaryKey({ columns: [t.collectionId, t.wordId] })
])

export const collectionWordsRelations = relations(collectionWords, ({ one }) => ({
    collection: one(collections, {
        fields: [collectionWords.collectionId],
        references: [collections.id]
    }),
    word: one(words, {
        fields: [collectionWords.wordId],
        references: [words.id]
    })
}))

//#endregion