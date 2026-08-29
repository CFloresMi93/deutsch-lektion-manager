import { pgTable, uuid, text, timestamp, varchar, check, unique, boolean, integer, index } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { words } from "../words";
import { effectsOnSyntax } from "../../enums";

export const conjunctions = pgTable('conjunctions', {
    id: uuid("id").primaryKey().references(() => words.id, { onDelete: 'cascade' }),
    effectOnSyntax: effectsOnSyntax("effect_on_syntax").notNull()
})

export const conjunctionsRelations = relations(conjunctions, ({ one }) => ({
    words: one(words, {
        fields: [conjunctions.id],
        references: [words.id]
    })
}))
