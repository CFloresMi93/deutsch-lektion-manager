import { beforeAll, describe, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { db, runInTransaction } from "../src/lib/client";
import { lexemes, users } from "../src/db/_index";
import { currentClient, useFreshDatabase } from "./support/pglite-client";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

beforeAll(async () => {
  await useFreshDatabase();
});

describe("PGlite test database", () => {
  test("AC-PRUEBAS-03: all drizzle migrations applied and tables exist", async () => {
    const expected = [
      "users", "api_keys", "collections", "user_collections_saved", "collection_items",
      "lexemes", "noun_forms", "verb_forms", "adjective_forms", "preposition_info",
      "conjunction_info", "senses",
    ];
    const res = await currentClient().query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    const tables = res.rows.map((r) => r.table_name);
    for (const t of expected) expect(tables).toContain(t);

    const journal = await Bun.file("drizzle/meta/_journal.json").json();
    const applied = await currentClient().query<{ n: number }>(
      "SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations",
    );
    expect(applied.rows[0]?.n).toBe(journal.entries.length);
  });

  test("pg_trgm extension is loaded", async () => {
    const res = await currentClient().query<{ s: number }>("SELECT similarity('bahn', 'bahnhof') AS s");
    expect(res.rows[0]?.s).toBeGreaterThan(0);
  });

  test("AC-PRUEBAS-04: lexemes without id get a valid UUID by default", async () => {
    const [row] = await db.insert(lexemes).values({ lemma: "Bahnhof", pos: "noun", signature: "r|Bahnhöfe" }).returning();
    expect(row?.id).toMatch(UUID_RE);
    const raw = await currentClient().query<{ id: string }>(
      "INSERT INTO lexemes (lemma, pos) VALUES ('Straße', 'noun') RETURNING id",
    );
    expect(raw.rows[0]?.id).toMatch(UUID_RE);
    expect(raw.rows[0]?.id).not.toBe(row?.id);
  });

  test("runInTransaction rolls back every write when the callback fails", async () => {
    const email = "rollback@test.local";
    await expect(
      runInTransaction(async () => {
        await db.insert(users).values({ name: "Rollback", email, password: "x" });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const found = await db.select().from(users).where(eq(users.email, email));
    expect(found).toHaveLength(0);
  });

  test("db.execute works (used by /status)", async () => {
    const result = await db.execute(sql`select 1 as one`);
    expect(result).toBeTruthy();
  });

  test("app services reach PGlite through the mocked client (GET /status)", async () => {
    const { app } = await import("../src/app");
    const res = await app.request("/status");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { database?: { status?: string } };
    expect(JSON.stringify(body)).toContain('"up"');
  });

  test("useFreshDatabase gives a migrated database with only the seeded closed classes", async () => {
    await db.insert(users).values({ name: "Temp", email: "temp@test.local", password: "x" });
    await useFreshDatabase();
    expect(await db.select().from(users)).toHaveLength(0);
    expect(await db.select().from(lexemes).where(eq(lexemes.seeded, false))).toHaveLength(0);
  });
});
