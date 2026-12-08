// Database size against the free Neon limit (specs/ia-control.md): shown by
// GET /status and used to stop sentence generation near the limit.
import { sql } from "drizzle-orm";
import { db } from "../lib/client";
import { DB_GENERATION_STOP_RATIO, DB_LIMIT_BYTES } from "./config";

export type DatabaseSize = { sizeBytes: number; limitBytes: number; usage: number };

class DatabaseStorage {
  /** Current database size, its limit and the used ratio (0 to 1; above 1 when over). */
  async size(): Promise<DatabaseSize> {
    const result: any = await db.execute(sql`select pg_database_size(current_database()) as size`);
    // postgres-js returns the rows, PGlite `{ rows }`; bigint arrives as text or number
    const [row] = Array.isArray(result) ? result : result.rows;
    const sizeBytes = Number(row.size);
    return { sizeBytes, limitBytes: DB_LIMIT_BYTES, usage: sizeBytes / DB_LIMIT_BYTES };
  }

  /** True when the database uses at least DB_GENERATION_STOP_RATIO of its limit. */
  async isNearLimit(): Promise<boolean> {
    return (await this.size()).usage >= DB_GENERATION_STOP_RATIO;
  }
}

export const databaseStorage = new DatabaseStorage();

/** Whether sentence generation must stop because the database is near its limit. */
export const isDatabaseNearLimit = (): Promise<boolean> => databaseStorage.isNearLimit();
