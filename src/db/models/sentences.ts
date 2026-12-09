// Sentence bank (specs/frases.md): sentences shared by every user and the senses each one uses.
import { pgTable, uuid, text, timestamp, integer, jsonb, index, primaryKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { senses } from "./senses";

export const sentences = pgTable("sentences", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    de: text("de").notNull(),
    es: text("es").notNull(),
    template: text("template").notNull(),
    // Slot[] of specs/api-v2.md («Sentence»)
    slots: jsonb("slots").notNull(),
    accepted: text("accepted").array().notNull(),
    servedCount: integer("served_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    check("chk_sentence_accepted", sql`cardinality(${t.accepted}) between 1 and 4`),
]);

export const sentenceSenses = pgTable("sentence_senses", {
    sentenceId: uuid("sentence_id").notNull().references(() => sentences.id, { onDelete: "cascade" }),
    senseId: uuid("sense_id").notNull().references(() => senses.id, { onDelete: "cascade" }),
}, (t) => [
    primaryKey({ columns: [t.sentenceId, t.senseId] }),
    index("idx_sentence_senses_sense").on(t.senseId),
]);
