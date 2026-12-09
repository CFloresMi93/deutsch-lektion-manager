// Test replacement for src/lib/client.ts: same exports (`db`, `runInTransaction`, `outsideTransaction`),
// backed by in-memory PGlite instead of postgres-js. Installed by tests/preload.ts
// through Bun's mock.module, so production code never changes.
import { AsyncLocalStorage } from "node:async_hooks";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import * as schemas from "../../src/db/_index";
import { createAfterCommit, createTransactionRunner } from "../../src/lib/transaction";

export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));

function wrap(client: PGlite) {
  return drizzle(client, { schema: schemas });
}

type TestDb = ReturnType<typeof wrap>;

// uuidv7() is native in PostgreSQL 18+. If this PGlite build lacks it, define a
// compatible SQL version before migrating. It lives only in tests/, never in drizzle/.
const UUIDV7_FALLBACK = `
CREATE FUNCTION uuidv7() RETURNS uuid AS $$
  SELECT encode(
    set_bit(set_bit(
      overlay(uuid_send(gen_random_uuid())
        placing substring(int8send(floor(extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
        from 1 for 6),
      52, 1), 53, 1), 'hex')::uuid;
$$ LANGUAGE sql VOLATILE;`;

/** Empty in-memory database with pg_trgm and uuidv7(), no migrations applied. */
export async function createDatabase(): Promise<PGlite> {
  const client = await PGlite.create({ extensions: { pg_trgm } });
  const has = await client.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'uuidv7'",
  );
  if ((has.rows[0]?.n ?? 0) === 0) await client.exec(UUIDV7_FALLBACK);
  return client;
}

/** Applies the migrations of `folder` (default: drizzle/) that are not applied yet. */
export async function migrateDatabase(client: PGlite, folder = MIGRATIONS_FOLDER) {
  await migrate(wrap(client), { migrationsFolder: folder });
}

async function createMigrated(): Promise<PGlite> {
  const client = await createDatabase();
  await migrateDatabase(client);
  return client;
}

let template: PGlite | undefined;
let current: { client: PGlite; db: TestDb } | undefined;

/** Migrated template, created once per `bun test` process; fresh databases clone it. */
async function getTemplate(): Promise<PGlite> {
  template ??= await createMigrated();
  return template;
}

/** Replaces the active database with a fresh, migrated, empty one. */
export async function useFreshDatabase(): Promise<PGlite> {
  const client = (await (await getTemplate()).clone()) as PGlite;
  await useDatabase(client);
  return client;
}

/** Makes `client` the active database (it is closed when replaced). */
export async function useDatabase(client: PGlite) {
  const previous = current;
  current = { client, db: wrap(client) };
  if (previous && previous.client !== client) await previous.client.close();
}

/** Raw PGlite client of the active database (for direct SQL in tests). */
export function currentClient(): PGlite {
  if (!current) throw new Error("Test database not initialised (tests/preload.ts)");
  return current.client;
}

function currentDb(): TestDb {
  if (!current) throw new Error("Test database not initialised (tests/preload.ts)");
  return current.db;
}

const txStorage = new AsyncLocalStorage<any>();

export const db = new Proxy({} as TestDb, {
  get(_target, prop) {
    const target = txStorage.getStore() ?? currentDb();
    const value = Reflect.get(target, prop, target);
    return typeof value === "function" ? value.bind(target) : value;
  },
});

// Same runner as src/lib/client.ts: a nested call is a savepoint of the active
// transaction (PGlite has a single connection, so it could not open another one).
export const runInTransaction = createTransactionRunner(currentDb, txStorage);

/** Same as src/lib/client.ts: runs `cb` detached from the active transaction. */
export const outsideTransaction = <T>(cb: () => T): T => txStorage.exit(cb);

/** Same as src/lib/client.ts: runs `cb` once the active transaction commits. */
export const afterCommit = createAfterCommit(txStorage);
