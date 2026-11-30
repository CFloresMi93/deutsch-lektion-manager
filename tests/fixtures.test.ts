import { beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { db } from "../src/lib/client";
import { useFreshDatabase } from "./support/pglite-client";
import { createUserWithApiKey } from "./support/auth";
import { createCollection, seedWords } from "./support/seed";
import { NO_PLURAL, SEED_COUNTS_BY_TYPE, SEED_WORDS } from "./fixtures/words";

let ids: Map<string, string>;

const rows = async (query: ReturnType<typeof sql>) =>
  ((await db.execute(query)) as unknown as { rows: any[] }).rows;

beforeAll(async () => {
  await useFreshDatabase();
  ids = await seedWords();
});

describe("seed vocabulary (specs/pruebas.md Datos)", () => {
  test("every fixture word is stored once", () => {
    expect(ids.size).toBe(SEED_WORDS.length);
  });

  test("counts by type match the spec minimums", async () => {
    const counts = await rows(sql`select type, count(*)::int as n from words group by type`);
    const byType = Object.fromEntries(counts.map((r) => [r.type, r.n]));
    expect(byType).toEqual({ ...SEED_COUNTS_BY_TYPE });
    expect(byType.noun).toBeGreaterThanOrEqual(6);
    expect(byType.verb).toBeGreaterThanOrEqual(4);
    expect(byType.preposition).toBeGreaterThanOrEqual(3);
    expect(byType.adjective).toBeGreaterThanOrEqual(2);
  });

  test("category tables are filled for every typed word", async () => {
    const [c] = await rows(sql`select
      (select count(*)::int from nouns) as nouns,
      (select count(*)::int from verbs) as verbs,
      (select count(*)::int from prepositions) as prepositions,
      (select count(*)::int from adjectives) as adjectives,
      (select count(*)::int from conjunctions) as conjunctions,
      (select count(*)::int from meanings) as meanings`);
    expect(c).toMatchObject({ nouns: 6, verbs: 4, prepositions: 3, adjectives: 2, conjunctions: 1 });
    expect(c.meanings).toBeGreaterThanOrEqual(SEED_WORDS.length);
  });

  test("nouns cover the three genders and one has no plural", async () => {
    const nouns = await rows(sql`select gender, plural from nouns`);
    expect(new Set(nouns.map((n) => n.gender))).toEqual(new Set(["r", "e", "s"]));
    expect(nouns.filter((n) => n.plural === NO_PLURAL)).toHaveLength(1);
  });

  test("verbs: irregular, separable, with fixed preposition and with sein", async () => {
    const verbs = await rows(sql`select w.word, v.type, v."isSeparable" as sep, v.auxiliary from verbs v join words w on w.id = v.id`);
    expect(verbs.some((v) => v.type === "irregular")).toBe(true);
    expect(verbs.some((v) => v.sep === true)).toBe(true);
    expect(verbs.some((v) => v.auxiliary === "sein")).toBe(true);
    const fixed = await rows(sql`select fixed_cases from verb_prepositions`);
    expect(fixed).toHaveLength(1);
  });

  test("prepositions: accusative, dative and two-way", async () => {
    const preps = await rows(sql`select governed_case from prepositions`);
    expect(new Set(preps.map((p) => p.governed_case))).toEqual(new Set(["accusative", "dative", "two-way"]));
  });

  test("createCollection links the given words to a user's collection", async () => {
    const { user } = await createUserWithApiKey();
    const col = await createCollection(user.id, "Verkehr", [ids.get("Bahnhof")!, ids.get("fahren")!]);
    const linked = await rows(sql`select word_id from collection_words where collection_id = ${col.id}`);
    expect(linked).toHaveLength(2);
    expect(col.userId).toBe(user.id);
  });
});
