import { pgTable, uuid, text, timestamp, varchar, check, unique, boolean, integer, index } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { words } from "../words";
import { governedCases } from "../../enums";
import { verbPrepositions } from "./verbs";

export const prepositions = pgTable('prepositions', {
    id: uuid("id").primaryKey().references(() => words.id, { onDelete: 'cascade' }),
    governedCase: governedCases('governed_case').notNull()
})

export const prepositionsRelations = relations(prepositions, ({ one, many }) => ({
    words: one(words, {
        fields: [prepositions.id],
        references: [words.id]
    }),
    verbPrepositions: many(verbPrepositions)
}))