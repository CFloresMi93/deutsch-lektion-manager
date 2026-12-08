import { pgTable, uuid, text, timestamp, varchar, check, unique, boolean, integer, index, primaryKey } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { users } from "./users";
import { senses } from "./senses";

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
    collectionItems: many(collectionItems)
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

//#region COLLECTIONS <--> SENSES

export const collectionItems = pgTable("collection_items", {
    collectionId: uuid("collection_id").notNull().references(() => collections.id, { onDelete: "cascade" }),
    senseId: uuid("sense_id").notNull().references(() => senses.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    primaryKey({ columns: [t.collectionId, t.senseId] }),
    index("idx_collection_item_sense").on(t.senseId),
])

export const collectionItemsRelations = relations(collectionItems, ({ one }) => ({
    collection: one(collections, {
        fields: [collectionItems.collectionId],
        references: [collections.id]
    }),
    sense: one(senses, {
        fields: [collectionItems.senseId],
        references: [senses.id]
    })
}))

//#endregion
