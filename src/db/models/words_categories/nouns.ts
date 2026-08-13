import { pgTable, uuid, varchar, boolean } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { words } from "../words";
import { genders } from "../../enums";

export const nouns = pgTable("nouns", {
  id: uuid("id")
    .primaryKey()
    .references(() => words.id, { onDelete: "cascade" }),
  gender: genders("gender").notNull(),
  plural: varchar("plural", { length: 255 }).notNull(),
  isNDeclinison: boolean("is_n_declinison").default(false),
});

export const nounsRelations = relations(nouns, ({ one }) => ({
  words: one(words, {
    fields: [nouns.id],
    references: [words.id],
  }),
}));
