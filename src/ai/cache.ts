// Global AI answer cache (specs/ia-control.md): shared by every user, for chat
// and review. Keys are SHA-256 hashes of the function and its normalized input;
// maintenance trims it to AI_CACHE_MAX_ROWS keeping the most used rows.
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { aiCache } from "../db/_index";
import { db } from "../lib/client";
import { clock } from "../lib/clock";
import { AI_CACHE_MAX_ROWS } from "./config";
import type { AiFunction } from "./models";

/** Stable key for `parts` of a call to `fn` (callers normalize text first). */
export function cacheKey(fn: AiFunction, parts: readonly unknown[]): string {
  return createHash("sha256").update(JSON.stringify([fn, ...parts])).digest("hex");
}

class AiCache {
  /** The cached answer of `key`, counting the hit; undefined when absent. */
  async get<T = unknown>(key: string, now: Date = clock.now()): Promise<T | undefined> {
    const [row] = await db
      .update(aiCache)
      .set({ hits: sql`${aiCache.hits} + 1`, lastUsedAt: now })
      .where(eq(aiCache.key, key))
      .returning({ response: aiCache.response });
    return row?.response as T | undefined;
  }

  /** Stores (or replaces) the answer of `key`. */
  async set(key: string, fn: AiFunction, response: unknown, now: Date = clock.now()): Promise<void> {
    await db
      .insert(aiCache)
      .values({ key, function: fn, response, lastUsedAt: now, createdAt: now })
      .onConflictDoUpdate({ target: aiCache.key, set: { response, lastUsedAt: now } });
  }

  /** Deletes the least used rows above `max` (fewest hits, then oldest use). Returns how many. */
  async trim(max: number = AI_CACHE_MAX_ROWS): Promise<number> {
    const kept = db
      .select({ key: aiCache.key })
      .from(aiCache)
      .orderBy(sql`${aiCache.hits} desc`, sql`${aiCache.lastUsedAt} desc`)
      .limit(max);
    const deleted = await db
      .delete(aiCache)
      .where(sql`${aiCache.key} not in (${kept})`)
      .returning({ key: aiCache.key });
    return deleted.length;
  }
}

export const aiCacheStore = new AiCache();
