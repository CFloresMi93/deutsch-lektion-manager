// Per-user corrections of a lexeme (specs/correcciones.md): only what changes.
import { pgTable, uuid, timestamp, jsonb, primaryKey, index } from "drizzle-orm/pg-core";
import { users } from "./users";
import { lexemes } from "./lexemes";
import type { OverridePatch } from "../../services/override-patch";

export const userOverrides = pgTable("user_overrides", {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    lexemeId: uuid("lexeme_id").notNull().references(() => lexemes.id, { onDelete: "cascade" }),
    patch: jsonb("patch").$type<OverridePatch>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    primaryKey({ columns: [t.userId, t.lexemeId] }),
    index("idx_user_overrides_lexeme").on(t.lexemeId),
]);
