import { pgTable, uuid, text, timestamp, varchar, check, unique, boolean, integer, index } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { wordsTypes } from "../enums";
import { nouns } from "./words_categories/nouns";
import { verbs } from "./words_categories/verbs";
import { adjetives } from "./words_categories/adjetives";
import { conjuntions } from "./words_categories/conjuntions";
import { prepositions } from "./words_categories/prepositions";
import { collectionWords } from "./collections";

export const words = pgTable("words", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    word: varchar("word", { length: 255 }).notNull(),
    meaning: varchar("meaning", { length: 255 }).notNull(),
    type: wordsTypes("type").notNull()

}, (t) => [
    unique("unq_word_meaning").on(t.word, t.meaning),
    index("idx_word_type").on(t.type),
    index('idx_search_word_trgm').using(
        "gin",
        sql`${t.word} gin_trgm_ops`
    ),
    index('idx_search_meaning_trgm').using(
        'gin',
        sql`${t.meaning} gin_trgm_ops`
    )
])

export const wordsRelations = relations(words, ({ one, many }) => ({
    nouns: one(nouns, {
        fields: [words.id],
        references: [nouns.id]
    }),
    verbs: one(verbs, {
        fields: [words.id],
        references: [verbs.id]
    }),
    adjetives: one(adjetives, {
        fields: [words.id],
        references: [adjetives.id]
    }),
    conjuntions: one(conjuntions, {
        fields: [words.id],
        references: [conjuntions.id]
    }),
    prepositions: one(prepositions, {
        fields: [words.id],
        references: [prepositions.id]
    }),
    collectionWords: many(collectionWords)
}))