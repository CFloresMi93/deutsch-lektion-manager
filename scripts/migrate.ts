/**
 * Applies pending Drizzle migrations to the database in `DATABASE_URL`.
 *
 * Run it through Bun so the right env file is loaded, e.g.:
 *   bun --env-file=.env      run scripts/migrate.ts   # local
 *   bun --env-file=dev.env   run scripts/migrate.ts   # Neon
 *
 * We call the migrator directly instead of `drizzle-kit migrate` because
 * `drizzle-kit` spawns a child process that re-auto-loads `.env`, which
 * silently overrides `--env-file` and points the migration at the wrong DB.
 */
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { env } from "../src/validators/env";

const host = new URL(env.DATABASE_URL).host;
console.log(`Applying migrations to ${host} ...`);

const client = postgres(env.DATABASE_URL, { max: 1 });
const db = drizzle(client);

await migrate(db, { migrationsFolder: "./drizzle" });

console.log(`Migrations applied to ${host}`);
await client.end();
