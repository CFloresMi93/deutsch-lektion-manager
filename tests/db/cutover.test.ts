// AC-MODELO-01 (F065): the v2 cut-over on a database that already has the v1
// tables with data. Migrations up to the last v1 one are applied first, v1 rows
// are inserted, then the remaining migrations run as they would at startup.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm, cp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { apiRequest } from "../support/contract-request";
import { createUserWithApiKey } from "../support/auth";
import {
  MIGRATIONS_FOLDER,
  createDatabase,
  migrateDatabase,
  useDatabase,
  useFreshDatabase,
} from "../support/pglite-client";

const LAST_V1_MIGRATION = "0007_fix_english_spelling";

// Every table after all migrations: the v2 cut-over ones plus the later phases' (P4 AI control)
const V2_TABLES = [
  "adjective_forms", "ai_brake", "ai_cache", "ai_jobs", "ai_usage", "api_keys", "collection_items", "collections", "conjunction_info", "lexemes",
  "maintenance_runs", "noun_forms", "preposition_info", "senses", "sentence_senses", "sentences", "user_collections_saved", "user_overrides", "users",
  "verb_forms",
];
const V1_ONLY_TABLES = [
  "words", "meanings", "nouns", "verbs", "verb_prepositions", "adjectives", "prepositions",
  "conjunctions", "collection_words",
];
const V1_ONLY_ENUMS = ["words_types", "verb_type", "effects_on_syntax", "fixed_cases"];

let tmp: string;
let client: PGlite;
let user: Awaited<ReturnType<typeof createUserWithApiKey>>;

/** drizzle/ cut after the last v1 migration: the database production had before v2. */
async function v1MigrationsFolder() {
  const folder = join(tmp, "drizzle-v1");
  await mkdir(join(folder, "meta"), { recursive: true });
  const journal = await Bun.file(join(MIGRATIONS_FOLDER, "meta/_journal.json")).json();
  const last = journal.entries.findIndex((e: { tag: string }) => e.tag === LAST_V1_MIGRATION);
  expect(last).toBeGreaterThanOrEqual(0);
  journal.entries = journal.entries.slice(0, last + 1);
  for (const entry of journal.entries) {
    await cp(join(MIGRATIONS_FOLDER, `${entry.tag}.sql`), join(folder, `${entry.tag}.sql`));
  }
  await Bun.write(join(folder, "meta/_journal.json"), JSON.stringify(journal));
  return folder;
}

const names = async (sql: string) => (await client.query<{ name: string }>(sql)).rows.map((r) => r.name).sort();

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "cutover-"));
  client = await createDatabase();
  await migrateDatabase(client, await v1MigrationsFolder());
  await useDatabase(client);

  // v1 data: a user with an API key, words of several types, a collection and a saved link
  user = await createUserWithApiKey("V1 user");
  const other = await createUserWithApiKey("Other v1 user");
  await client.exec(`
    INSERT INTO words (id, word, type) VALUES
      ('00000000-0000-7000-8000-000000000001', 'Bahnhof', 'noun'),
      ('00000000-0000-7000-8000-000000000002', 'warten', 'verb'),
      ('00000000-0000-7000-8000-000000000003', 'auf', 'preposition');
    INSERT INTO meanings (word_id, meaning) VALUES
      ('00000000-0000-7000-8000-000000000001', 'estación'),
      ('00000000-0000-7000-8000-000000000002', 'esperar');
    INSERT INTO nouns (id, gender, plural) VALUES ('00000000-0000-7000-8000-000000000001', 'r', 'Bahnhöfe');
    INSERT INTO verbs (id, type, present_3sg, preterite_3sg, perfect_participle, auxiliary)
      VALUES ('00000000-0000-7000-8000-000000000002', 'regular', 'wartet', 'wartete', 'gewartet', 'haben');
    INSERT INTO prepositions (id, governed_case) VALUES ('00000000-0000-7000-8000-000000000003', 'two-way');
    INSERT INTO verb_prepositions (verb_id, preposition_id, fixed_cases, meaning)
      VALUES ('00000000-0000-7000-8000-000000000002', '00000000-0000-7000-8000-000000000003', 'accusative', 'esperar a');
    INSERT INTO collections (id, user_id, name) VALUES ('00000000-0000-7000-8000-0000000000c1', '${other.user.id}', 'Reisen');
    INSERT INTO collection_words (collection_id, word_id)
      VALUES ('00000000-0000-7000-8000-0000000000c1', '00000000-0000-7000-8000-000000000001');
    INSERT INTO user_collections_saved (user_id, collection_id) VALUES ('${user.user.id}', '00000000-0000-7000-8000-0000000000c1');
  `);

  await migrateDatabase(client);
});

afterAll(async () => {
  await useFreshDatabase();
  await rm(tmp, { recursive: true, force: true });
});

describe("AC-MODELO-01: v2 cut-over over a v1 database with data", () => {
  test("only the v2 tables plus users and api_keys remain", async () => {
    expect(await names("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public'")).toEqual(V2_TABLES);
    const tables = await names("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public'");
    for (const t of V1_ONLY_TABLES) expect(tables).not.toContain(t);
  });

  test("the v1 enums no longer used are dropped", async () => {
    const enums = await names("SELECT typname AS name FROM pg_type WHERE typtype = 'e'");
    for (const e of V1_ONLY_ENUMS) expect(enums).not.toContain(e);
    expect(enums).toEqual(expect.arrayContaining(["pos", "gender", "auxiliary", "reflexive_cases", "governed_cases"]));
  });

  test("users and api_keys keep their rows; v1 collections are not migrated", async () => {
    const counts = await client.query<{ users: number; keys: number; collections: number; saved: number }>(`
      SELECT (SELECT count(*)::int FROM users) AS users, (SELECT count(*)::int FROM api_keys) AS keys,
             (SELECT count(*)::int FROM collections) AS collections, (SELECT count(*)::int FROM user_collections_saved) AS saved`);
    expect(counts.rows[0]).toEqual({ users: 2, keys: 2, collections: 0, saved: 0 });
  });

  test("the user's API key still works for GET /collections and POST /collections", async () => {
    const list = await apiRequest("/collections", { headers: user.headers });
    expect(list.status).toBe(200);
    expect(((await list.json()) as any).data).toEqual([]);

    const created = await apiRequest("/collections", {
      method: "POST",
      headers: { ...user.headers, "content-type": "application/json" },
      body: JSON.stringify({ name: "Nach v2", description: "Erste v2-Liste" }),
    });
    expect(created.status).toBe(201);
    const again = await apiRequest("/collections", { headers: user.headers });
    expect(((await again.json()) as any).data.map((c: any) => [c.name, c.wordCount, c.owner])).toEqual([["Nach v2", 0, true]]);
  });
});
