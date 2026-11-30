import { beforeAll, describe, expect, test } from "bun:test";
import { inArray } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { collections, collectionWords } from "../../src/db/models/collections";
import { collectionsService } from "../../src/services/collections.service";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { seedWords } from "../support/seed";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

const ITEM_KEYS = ["authorName", "createdAt", "description", "id", "name", "saved", "wordCount"];

/** Inserts a collection with an explicit createdAt, so the order is deterministic. */
async function insertCollection(
  userId: string,
  name: string,
  createdAt: string,
  options: { description?: string | null; wordIds?: string[]; id?: string } = {},
) {
  const [row] = await db
    .insert(collections)
    .values({
      ...(options.id ? { id: options.id } : {}),
      userId,
      name,
      description: options.description ?? null,
      createdAt: new Date(createdAt),
    })
    .returning();
  if (!row) throw new Error("test collection not created");
  const wordIds = options.wordIds ?? [];
  if (wordIds.length) {
    await db.insert(collectionWords).values(wordIds.map((wordId) => ({ collectionId: row.id, wordId })));
  }
  return row;
}

async function community(user: User, query = "") {
  const res = await apiRequest(`/collections/community${query}`, { headers: user.headers });
  return { status: res.status, body: (await res.json()) as any };
}

async function communityPage(user: User, query = "") {
  const { status, body } = await community(user, query);
  expect(status).toBe(200);
  return body.data as { items: any[]; total: number };
}

describe("GET /collections/community: listing and search", () => {
  let anna: User;
  let bruno: User;
  let clara: User;
  let ids: Map<string, string>;
  let oktoberfest: { id: string };
  let oficina: { id: string };
  let annas: { id: string };

  beforeAll(async () => {
    await useFreshDatabase();
    anna = await createUserWithApiKey("Anna");
    bruno = await createUserWithApiKey("Bruno");
    clara = await createUserWithApiKey("Clara");
    ids = await seedWords();
    oktoberfest = await insertCollection(bruno.user.id, "Jerga del Oktoberfest", "2026-01-01T10:00:00Z", {
      description: "Palabras de fiesta",
      wordIds: [ids.get("Fenster")!, ids.get("gut")!],
    });
    oficina = await insertCollection(clara.user.id, "En la Oficina", "2026-02-01T10:00:00Z", {
      description: "Vocabulario del trabajo",
    });
    annas = await insertCollection(anna.user.id, "Mis palabras", "2026-03-01T10:00:00Z", {
      wordIds: [ids.get("Fenster")!],
    });
  });

  test("AC-COM-01: only other users' collections, newest first", async () => {
    const page = await communityPage(anna);
    expect(page.items.map((c) => c.id)).toEqual([oficina.id, oktoberfest.id]);
    expect(page.total).toBe(2);

    const brunoPage = await communityPage(bruno);
    expect(brunoPage.items.map((c) => c.id)).toEqual([annas.id, oficina.id]);
  });

  test("AC-COM-01: same createdAt is ordered by id", async () => {
    const createdAt = "2025-06-01T00:00:00Z";
    const high = await insertCollection(clara.user.id, "Tie B", createdAt, {
      id: "00000000-0000-7000-8000-00000000000b",
    });
    const low = await insertCollection(clara.user.id, "Tie A", createdAt, {
      id: "00000000-0000-7000-8000-00000000000a",
    });
    const page = await communityPage(anna, "?q=tie");
    expect(page.items.map((c) => c.id)).toEqual([low.id, high.id]);
    await db.delete(collections).where(inArray(collections.id, [low.id, high.id]));
  });

  test("AC-COM-02: every item has the right fields and values", async () => {
    let page = await communityPage(anna);
    for (const item of page.items) expect(Object.keys(item).sort()).toEqual(ITEM_KEYS);

    const okt = page.items.find((c) => c.id === oktoberfest.id);
    expect(okt).toEqual({
      id: oktoberfest.id,
      name: "Jerga del Oktoberfest",
      description: "Palabras de fiesta",
      createdAt: "2026-01-01T10:00:00.000Z",
      authorName: "Bruno",
      wordCount: 2,
      saved: false,
    });
    expect(page.items.find((c) => c.id === oficina.id)).toMatchObject({
      authorName: "Clara",
      wordCount: 0,
      saved: false,
    });

    // Saved collections stay in the list, marked saved: true (only for that user)
    await collectionsService.addToMyFavourites(anna.user.id, oktoberfest.id);
    page = await communityPage(anna);
    expect(page.items.map((c) => [c.id, c.saved])).toEqual([
      [oficina.id, false],
      [oktoberfest.id, true],
    ]);
    const claraPage = await communityPage(clara);
    expect(claraPage.items.find((c) => c.id === oktoberfest.id)?.saved).toBe(false);
  });

  test("AC-COM-03: q searches name and description, case-insensitive", async () => {
    let page = await communityPage(anna, "?q=okto");
    expect(page.items.map((c) => c.name)).toEqual(["Jerga del Oktoberfest"]);
    expect(page.total).toBe(1);

    page = await communityPage(anna, "?q=TRABAJO");
    expect(page.items.map((c) => c.name)).toEqual(["En la Oficina"]);

    page = await communityPage(anna, `?q=${encodeURIComponent("  okto  ")}`);
    expect(page.items.map((c) => c.name)).toEqual(["Jerga del Oktoberfest"]);

    // The user's own collections never match
    page = await communityPage(anna, "?q=palabras");
    expect(page.items.map((c) => c.id)).toEqual([oktoberfest.id]);

    // LIKE wildcards are literal
    page = await communityPage(anna, "?q=%25");
    expect(page).toEqual({ items: [], total: 0 });
  });

  test("AC-COM-03: blank q is the same as no q", async () => {
    const without = await communityPage(anna);
    expect(await communityPage(anna, `?q=${encodeURIComponent("   ")}`)).toEqual(without);
    expect(await communityPage(anna, "?q=")).toEqual(without);
  });

  test("AC-COM-12: /community does not shadow /:id and is not read as an id", async () => {
    const own = await apiRequest(`/collections/${annas.id}`, { headers: anna.headers });
    expect(own.status).toBe(200);
    expect(((await own.json()) as any).data).toMatchObject({ id: annas.id, owner: true });

    const foreign = await apiRequest(`/collections/${oficina.id}`, { headers: anna.headers });
    expect(foreign.status).toBe(200);
    expect(((await foreign.json()) as any).data).toMatchObject({ id: oficina.id, owner: false });

    const { status, body } = await community(anna);
    expect(status).toBe(200);
    expect(body.data).toHaveProperty("items");
    expect(body.data).toHaveProperty("total");

    // Static sibling routes keep working too
    const search = await apiRequest("/collections/search?name=okto", { headers: anna.headers });
    expect(search.status).toBe(200);
  });
});

describe("GET /collections/community: pagination", () => {
  let anna: User;
  let bruno: User;
  let created: string[];

  beforeAll(async () => {
    await useFreshDatabase();
    anna = await createUserWithApiKey("Anna");
    bruno = await createUserWithApiKey("Bruno");
    created = [];
    for (let i = 0; i < 25; i++) {
      const day = String(i + 1).padStart(2, "0");
      const row = await insertCollection(bruno.user.id, `Lista ${i + 1}`, `2026-01-${day}T00:00:00Z`);
      created.push(row.id);
    }
    created.reverse(); // newest first
  });

  test("AC-COM-04: default limit 20, total counts every match", async () => {
    const page = await communityPage(anna);
    expect(page.items).toHaveLength(20);
    expect(page.total).toBe(25);
    expect(page.items.map((c) => c.id)).toEqual(created.slice(0, 20));
  });

  test("AC-COM-04: limit and offset page through the rest", async () => {
    let page = await communityPage(anna, "?limit=20");
    expect(page.items).toHaveLength(20);
    expect(page.total).toBe(25);

    page = await communityPage(anna, "?offset=20");
    expect(page.items.map((c) => c.id)).toEqual(created.slice(20));
    expect(page.total).toBe(25);

    page = await communityPage(anna, "?limit=50&offset=0");
    expect(page.items).toHaveLength(25);

    page = await communityPage(anna, "?limit=1&offset=30");
    expect(page).toEqual({ items: [], total: 25 });

    page = await communityPage(anna, "?q=lista%201&limit=5");
    expect(page.total).toBe(11); // Lista 1, 10..19
    expect(page.items).toHaveLength(5);
  });

  test("AC-COM-04: out-of-range limit or offset answer 400", async () => {
    for (const query of ["?limit=0", "?limit=51", "?offset=-1", "?limit=abc", "?limit=2.5"]) {
      const { status, body } = await community(anna, query);
      expect({ query, status }).toEqual({ query, status: 400 });
      expect(body.success).toBe(false);
    }
  });

  test("without x-api-key it answers 401", async () => {
    const res = await apiRequest("/collections/community");
    expect(res.status).toBe(401);
  });
});
