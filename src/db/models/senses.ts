// One meaning of a lexeme with its use (specs/modelo-datos.md).
import { pgTable, uuid, text, timestamp, smallint, varchar, index, check } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { auxiliaries, prepositionCases, reflexiveCases } from "../enums";
import { lexemes } from "./lexemes";
import { users } from "./users";
import { collectionItems } from "./collections";

export const senses = pgTable("senses", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    lexemeId: uuid("lexeme_id").notNull().references(() => lexemes.id, { onDelete: "cascade" }),
    order: smallint("order").notNull().default(0),
    translations: text("translations").array().notNull(),
    // Filled by the database (search_keys in drizzle/0009_search_key_functions.sql)
    translationsSearch: text("translations_search").notNull().generatedAlwaysAs(sql`search_keys(translations)`),
    note: varchar("note", { length: 60 }),
    reflexive: reflexiveCases("reflexive").notNull().default("none"),
    prepLexemeId: uuid("prep_lexeme_id").references(() => lexemes.id),
    prepCase: prepositionCases("prep_case"),
    auxOverride: auxiliaries("aux_override"),
    exampleDe: text("example_de"),
    exampleEs: text("example_es"),
    // Not null = private sense of that user
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    index("idx_sense_lexeme").on(t.lexemeId),
    index("idx_sense_owner").on(t.ownerUserId),
    index("idx_sense_translations_search_trgm").using("gin", sql`${t.translationsSearch} gin_trgm_ops`),
    check("chk_sense_translations", sql`cardinality(${t.translations}) between 1 and 3`),
    check("chk_sense_preposition", sql`(${t.prepLexemeId} is null) = (${t.prepCase} is null)`),
]);

export const sensesRelations = relations(senses, ({ one, many }) => ({
    lexeme: one(lexemes, { fields: [senses.lexemeId], references: [lexemes.id], relationName: "lexemeSenses" }),
    preposition: one(lexemes, { fields: [senses.prepLexemeId], references: [lexemes.id] }),
    owner: one(users, { fields: [senses.ownerUserId], references: [users.id] }),
    collectionItems: many(collectionItems),
}));
