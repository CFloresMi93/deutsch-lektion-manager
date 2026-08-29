import { pgTable, uuid, text, timestamp, varchar, check, unique, boolean, integer, index, smallint } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { wordsTypes } from "../enums";
import { nouns } from "./words_categories/nouns";
import { verbs } from "./words_categories/verbs";
import { adjectives } from "./words_categories/adjectives";
import { conjunctions } from "./words_categories/conjunctions";
import { prepositions } from "./words_categories/prepositions";
import { collectionWords } from "./collections";

export const words = pgTable("words", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    word: varchar("word", { length: 255 }).notNull(),
    type: wordsTypes("type").notNull()

}, (t) => [
    unique("unq_word_type").on(t.word, t.type),
    index("idx_word_type").on(t.type),
    index('idx_search_word_trgm').using(
        "gin",
        sql`${t.word} gin_trgm_ops`
    )
])

export const meanings = pgTable("meanings", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    wordId: uuid("word_id").notNull().references(() => words.id, { onDelete: "cascade" }),
    meaning: varchar("meaning", { length: 255 }).notNull(),
    order: smallint("order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
}, (t) => [
    unique("unq_word_meaning").on(t.wordId, t.meaning),
    index("idx_meaning_word").on(t.wordId),
    index('idx_search_meaning_trgm').using(
        'gin',
        sql`${t.meaning} gin_trgm_ops`
    )
])

export const wordsRelations = relations(words, ({ one, many }) => ({
    meanings: many(meanings),
    nouns: one(nouns, {
        fields: [words.id],
        references: [nouns.id]
    }),
    verbs: one(verbs, {
        fields: [words.id],
        references: [verbs.id]
    }),
    adjectives: one(adjectives, {
        fields: [words.id],
        references: [adjectives.id]
    }),
    conjunctions: one(conjunctions, {
        fields: [words.id],
        references: [conjunctions.id]
    }),
    prepositions: one(prepositions, {
        fields: [words.id],
        references: [prepositions.id]
    }),
    collectionWords: many(collectionWords)
}))

export const meaningsRelations = relations(meanings, ({ one }) => ({
    words: one(words, {
        fields: [meanings.wordId],
        references: [words.id]
    })
}))