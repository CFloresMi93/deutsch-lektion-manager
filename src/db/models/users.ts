import { pgTable, uuid, text, timestamp, varchar, check, unique, boolean, integer } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { collections, userCollectionSaved } from "./collections";
import { refreshTokens } from "./refreshTokens";

export const users = pgTable("users", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    name: varchar("name", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    password: varchar("password", { length: 255 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
        .notNull()
        .defaultNow()
        .$onUpdate(() => new Date())
}, (t) => [
    unique("unq_email").on(t.email)
])

export const usersRelations = relations(users, ({ one, many }) => ({
    collections: many(collections),
    userCollectionSaved: many(userCollectionSaved),
    refreshTokens: many(refreshTokens)
}))