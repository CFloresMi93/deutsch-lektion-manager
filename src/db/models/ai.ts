// AI control tables (specs/ia-control.md): per-user daily usage, global cache,
// job queue, maintenance runs and the global brake.
import { pgTable, uuid, text, timestamp, integer, date, jsonb, index, primaryKey, smallint, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { aiJobStatuses, aiQuotaFunctions } from "../enums";
import { users } from "./users";

/** AI calls counted per user, Pacific day and quota function. */
export const aiUsage = pgTable("ai_usage", {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    function: aiQuotaFunctions("function").notNull(),
    count: integer("count").notNull().default(0),
}, (t) => [
    primaryKey({ columns: [t.userId, t.day, t.function] }),
    index("idx_ai_usage_day").on(t.day),
]);

/** Global cache of AI answers (chat and review), keyed by a hash of the request. */
export const aiCache = pgTable("ai_cache", {
    key: text("key").primaryKey(),
    function: text("function").notNull(),
    response: jsonb("response").notNull(),
    hits: integer("hits").notNull().default(0),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    index("idx_ai_cache_usage").on(t.hits, t.lastUsedAt),
]);

/** Background job queue (one in-process worker, no polling). */
export const aiJobs = pgTable("ai_jobs", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    // Free text: a new kind is a new handler in the registry, not a migration
    kind: text("kind").notNull(),
    status: aiJobStatuses("status").notNull().default("queued"),
    payload: jsonb("payload").notNull(),
    result: jsonb("result"),
    attempts: integer("attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    runAfter: timestamp("run_after", { withTimezone: true }).notNull().defaultNow(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    index("idx_ai_jobs_ready").on(t.status, t.runAfter),
    index("idx_ai_jobs_user").on(t.userId),
]);

/** One row per maintenance run; the newest tells whether another is due. */
export const maintenanceRuns = pgTable("maintenance_runs", {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
    summary: jsonb("summary"),
}, (t) => [
    index("idx_maintenance_runs_ran_at").on(t.ranAt),
]);

/**
 * Global brake: a single row (id 1). AI is unavailable while
 * `unavailable_until` is in the future; no row means available.
 */
export const aiBrake = pgTable("ai_brake", {
    id: smallint("id").primaryKey().default(1),
    unavailableUntil: timestamp("unavailable_until", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
    check("chk_ai_brake_single_row", sql`${t.id} = 1`),
]);
