// Test replacement for src/lib/client.ts: same exports (`db`, `runInTransaction`),
// backed by in-memory PGlite instead of postgres-js. Installed by tests/preload.ts
// through Bun's mock.module, so production code never changes.
import { AsyncLocalStorage } from "node:async_hooks";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import * as schemas from "../../src/db/_index";

const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));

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

async function createMigrated(): Promise<PGlite> {
  const client = await PGlite.create({ extensions: { pg_trgm } });
  const has = await client.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'uuidv7'",
  );
  if ((has.rows[0]?.n ?? 0) === 0) await client.exec(UUIDV7_FALLBACK);
  await migrate(wrap(client), { migrationsFolder: MIGRATIONS_FOLDER });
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
  const previous = current;
  current = { client, db: wrap(client) };
  if (previous) await previous.client.close();
  return client;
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

// PGlite has a single connection, so a nested runInTransaction (e.g. the enrich
// service calling wordsService.insertRaw inside its own transaction) cannot open a
// second top-level transaction like postgres-js does on another pooled connection:
// it would wait forever. Nested calls become a savepoint of the active transaction.
export async function runInTransaction<T>(cb: () => Promise<T>): Promise<T> {
  const active = txStorage.getStore() ?? currentDb();
  return active.transaction(async (tx: any) => txStorage.run(tx, cb));
}
