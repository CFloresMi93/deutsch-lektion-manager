import { pgTable, uuid, text, timestamp, varchar, check, unique, boolean, integer, index } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { words } from "../words";

export const adjectives = pgTable('adjectives', {
    id: uuid("id").primaryKey().references(() => words.id, { onDelete: 'cascade' }),
    comparative: varchar("comparative", { length: 64 }).notNull(),
    superlative: varchar('superlative', { length: 64 }).notNull(),
    isIrregular: boolean('is_irregular').default(false)
})

export const adjectivesRelations = relations(adjectives, ({ one }) => ({
    words: one(words, {
        fields: [adjectives.id],
        references: [words.id]
    })
}))
