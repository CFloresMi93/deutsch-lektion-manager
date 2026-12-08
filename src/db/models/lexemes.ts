// v2 vocabulary (specs/modelo-datos.md): a lexeme (what inflects the same way)
// with one optional grammar row for its pos. Senses live in ./senses.ts.
import { pgTable, uuid, text, timestamp, boolean, jsonb, index, unique, check } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import {
  auxiliaries,
  genders,
  governedCases,
  nounNumbers,
  pos,
  verbClasses,
  wordOrders,
} from "../enums";
import { senses } from "./senses";

export const lexemes = pgTable("lexemes", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    lemma: text("lemma").notNull(),
    // Filled by the database (search_key in drizzle/0009_search_key_functions.sql)
    lemmaSearch: text("lemma_search").notNull().generatedAlwaysAs(sql`search_key(lemma)`),
    pos: pos("pos").notNull(),
    // noun: "<gender>|<plural>"; verb: separable prefix; pronoun: subtype; rest: ""
    signature: text("signature").notNull().default(""),
    seeded: boolean("seeded").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    unique("unq_lexeme_lemma_pos_signature").on(t.lemma, t.pos, t.signature),
    index("idx_lexeme_lemma_search").on(t.lemmaSearch),
    index("idx_lexeme_lemma_search_trgm").using("gin", sql`${t.lemmaSearch} gin_trgm_ops`),
]);

const lexemeId = () => uuid("lexeme_id").primaryKey().references(() => lexemes.id, { onDelete: "cascade" });

export const nounForms = pgTable("noun_forms", {
    lexemeId: lexemeId(),
    gender: genders("gender"),
    plural: text("plural"),
    genitiveSingular: text("genitive_singular"),
    number: nounNumbers("number").notNull().default("both"),
    nDeclension: boolean("n_declension").notNull().default(false),
}, (t) => [
    check("chk_noun_gender", sql`${t.gender} is not null or ${t.number} = 'plural'`),
    check("chk_noun_plural", sql`${t.plural} is not null or ${t.number} = 'singular'`),
]);

export const verbForms = pgTable("verb_forms", {
    lexemeId: lexemeId(),
    present2sg: text("present_2sg").notNull(),
    present3sg: text("present_3sg").notNull(),
    preterite3sg: text("preterite_3sg").notNull(),
    participle: text("participle").notNull(),
    auxiliary: auxiliaries("auxiliary").notNull(),
    separablePrefix: text("separable_prefix"),
    verbClass: verbClasses("verb_class").notNull(),
}, (t) => [
    check(
        "chk_verb_forms_not_empty",
        sql`${t.present2sg} <> '' and ${t.present3sg} <> '' and ${t.preterite3sg} <> '' and ${t.participle} <> ''`,
    ),
]);

export const adjectiveForms = pgTable("adjective_forms", {
    lexemeId: lexemeId(),
    comparative: text("comparative"),
    superlative: text("superlative"),
    declinable: boolean("declinable").notNull().default(true),
});

export const prepositionInfo = pgTable("preposition_info", {
    lexemeId: lexemeId(),
    governedCase: governedCases("governed_case").notNull(),
    // article -> contracted form, e.g. { "dem": "zum", "der": "zur" }
    contractions: jsonb("contractions").$type<Record<string, string>>().notNull().default({}),
});

export const conjunctionInfo = pgTable("conjunction_info", {
    lexemeId: lexemeId(),
    wordOrder: wordOrders("word_order").notNull(),
});

export const lexemesRelations = relations(lexemes, ({ one, many }) => ({
    noun: one(nounForms),
    verb: one(verbForms),
    adjective: one(adjectiveForms),
    preposition: one(prepositionInfo),
    conjunction: one(conjunctionInfo),
    senses: many(senses, { relationName: "lexemeSenses" }),
}));

const grammarRelation = <T extends typeof nounForms | typeof verbForms | typeof adjectiveForms | typeof prepositionInfo | typeof conjunctionInfo>(table: T) =>
    relations(table, ({ one }) => ({
        lexeme: one(lexemes, { fields: [table.lexemeId], references: [lexemes.id] }),
    }));

export const nounFormsRelations = grammarRelation(nounForms);
export const verbFormsRelations = grammarRelation(verbForms);
export const adjectiveFormsRelations = grammarRelation(adjectiveForms);
export const prepositionInfoRelations = grammarRelation(prepositionInfo);
export const conjunctionInfoRelations = grammarRelation(conjunctionInfo);
