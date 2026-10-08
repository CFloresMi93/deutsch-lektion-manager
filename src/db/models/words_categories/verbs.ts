import {
  pgTable,
  uuid,
  text,
  timestamp,
  varchar,
  check,
  unique,
  boolean,
  integer,
  index,
  pgEnum,
  primaryKey,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { words } from "../words";
import { auxiliaries, fixedCases, verbType } from "../../enums";
import { prepositions } from "./prepositions";

export const verbs = pgTable("verbs", {
  id: uuid("id")
    .primaryKey()
    .references(() => words.id, { onDelete: "cascade" }),
  verbType: verbType("type").notNull(),
  isSeparable: boolean().default(false),
  prefix: varchar("prefix", { length: 25 }),
  present3sg: varchar("present_3sg", { length: 128 }).notNull(),
  preterite3sg: varchar("preterite_3sg", { length: 128 }).notNull(),
  perfectParticiple: varchar("perfect_participle", { length: 128 }).notNull(),
  auxiliary: auxiliaries("auxiliary").notNull(),
  reflexive: boolean().default(false)
});

export const verbsRelations = relations(verbs, ({ one, many }) => ({
  words: one(words, {
    fields: [verbs.id],
    references: [words.id],
  }),
  verbPrepositions: many(verbPrepositions),
}));

//#region VERB <--> PREPOSITIONS

export const verbPrepositions = pgTable(
  "verb_prepositions",
  {
    verbId: uuid("verb_id")
      .notNull()
      .references(() => words.id, { onDelete: "cascade" }),
    prepositionId: uuid("preposition_id")
      .notNull()
      .references(() => words.id, { onDelete: "cascade" }),
    fixedCase: fixedCases("fixed_cases").notNull(),
    meaning: varchar("meaning", { length: 255 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.verbId, t.prepositionId, t.fixedCase] })],
);

export const verbPrepositionsRelations = relations(
  verbPrepositions,
  ({ one }) => ({
    verbs: one(verbs, {
      fields: [verbPrepositions.verbId],
      references: [verbs.id],
    }),
    prepositions: one(prepositions, {
      fields: [verbPrepositions.prepositionId],
      references: [prepositions.id],
    }),
    // Direct link to the preposition's `words` row, so its text and
    // meanings resolve even if the `prepositions` category row is missing
    prepositionWord: one(words, {
      fields: [verbPrepositions.prepositionId],
      references: [words.id],
    }),
  }),
);

//#endregion
