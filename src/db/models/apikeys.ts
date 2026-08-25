import { pgTable, uuid, text, timestamp, index, unique } from "drizzle-orm/pg-core";
import { users } from "./users";
import { relations, sql } from "drizzle-orm";

export const apikeys = pgTable("api_keys", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [
    index("idx_user_id").on(t.userId),
    unique("unq_key_prefix").on(t.keyPrefix)
]);

export const apikeyRelations = relations(apikeys, ({ one }) => ({
    user: one(users, {
        fields: [apikeys.userId],
        references: [users.id]
    })
}))
