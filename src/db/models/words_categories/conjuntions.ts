import { pgTable, uuid, text, timestamp, varchar, check, unique, boolean, integer, index } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { words } from "../words";
import { effectsOnSyntax } from "../../enums";

export const conjuntions = pgTable('conjuntions', {
    id: uuid("id").primaryKey().references(() => words.id, { onDelete: 'cascade' }),
    effectOnSyntax: effectsOnSyntax("effect_on_syntax").notNull()
})

export const conjuntionsRelations = relations(conjuntions, ({ one }) => ({
    words: one(words, {
        fields: [conjuntions.id],
        references: [words.id]
    })
}))