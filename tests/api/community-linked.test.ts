// AC-COM-09 and AC-COM-10: a saved (linked) collection reads live and cannot be edited
import { beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { collections, collectionWords, userCollectionSaved } from "../../src/db/models/collections";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedWords } from "../support/seed";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

let anna: User;
let bruno: User;
let ids: Map<string, string>;

async function send(user: User, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { ...user.headers };
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await apiRequest(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

const wordIdsIn = async (collectionId: string) =>
  (await db.select().from(collectionWords).where(eq(collectionWords.collectionId, collectionId)))
    .map((r) => r.wordId)
    .sort();

const collectionRow = async (collectionId: string) =>
  (await db.select().from(collections).where(eq(collections.id, collectionId)))[0];

const linkCount = async (userId: string, collectionId: string) =>
  (
    await db
      .select()
      .from(userCollectionSaved)
      .where(and(eq(userCollectionSaved.userId, userId), eq(userCollectionSaved.collectionId, collectionId)))
  ).length;

/** Bruno's collection, saved by Anna through the API. */
async function linkedCollection(name: string, words: string[]) {
  const col = await createCollection(
    bruno.user.id,
    name,
    words.map((w) => ids.get(w)!),
    "Bruno's list",
  );
  const saved = await send(anna, "POST", `/collections/${col.id}/save`);
  expect(saved.status).toBe(200);
  expect(saved.body.data.owner).toBe(false);
  return col;
}

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
  bruno = await createUserWithApiKey("Bruno");
  ids = await seedWords();
});

describe("AC-COM-09: a linked collection reads up to date", () => {
  test("Anna sees the word Bruno adds after she saved it, without saving again", async () => {
    const col = await linkedCollection("Reisen", ["Bahnhof"]);

    const before = await send(anna, "GET", `/collections/${col.id}`);
    expect(before.status).toBe(200);
    expect(before.body.data.words.map((w: any) => w.word)).toEqual(["Bahnhof"]);

    // Bruno adds two words through the API
    const added = await send(bruno, "POST", `/collections/${col.id}/words`, {
      wordId: [ids.get("fahren")!, ids.get("Fenster")!],
    });
    expect(added.status).toBe(201);

    const after = await send(anna, "GET", `/collections/${col.id}`);
    expect(after.status).toBe(200);
    expect(after.body.data).toMatchObject({ id: col.id, userId: bruno.user.id, owner: false });
    expect(after.body.data.words.map((w: any) => w.word).sort()).toEqual(["Bahnhof", "Fenster", "fahren"]);

    const grouped = await send(anna, "GET", `/words/by-collections?ids=${col.id}`);
    expect(grouped.status).toBe(200);
    expect(grouped.body.data.nouns.map((w: any) => w.word).sort()).toEqual(["Bahnhof", "Fenster"]);
    expect(grouped.body.data.verbs.map((w: any) => w.word)).toEqual(["fahren"]);

    // GET /collections shows the new count, and the link was not recreated
    const mine = await send(anna, "GET", "/collections");
    expect(mine.body.data.find((c: any) => c.id === col.id)).toMatchObject({ owner: false, wordCount: 3 });
    expect(await linkCount(anna.user.id, col.id)).toBe(1);
  });

  test("a word Bruno erases disappears from Anna's view too", async () => {
    const col = await linkedCollection("Haus", ["Fenster", "gut"]);

    const erased = await send(bruno, "DELETE", "/collections/erase-word", {
      collectionId: col.id,
      wordId: ids.get("gut")!,
    });
    expect(erased.status).toBe(200);

    const after = await send(anna, "GET", `/collections/${col.id}`);
    expect(after.body.data.words.map((w: any) => w.word)).toEqual(["Fenster"]);
  });
});

describe("AC-COM-10: Anna cannot edit a linked collection", () => {
  test("PATCH, DELETE, POST words and erase-word answer 404 and change nothing", async () => {
    const col = await linkedCollection("Nur lesen", ["gut", "Fenster"]);
    const rowBefore = await collectionRow(col.id);
    const wordsBefore = await wordIdsIn(col.id);

    const patch = await send(anna, "PATCH", `/collections/${col.id}`, { name: "Mine now", description: null });
    expect(patch.status).toBe(404);
    expect(patch.body.code).toBe("COLLECTION_NOT_UPDATED");

    const addWords = await send(anna, "POST", `/collections/${col.id}/words`, {
      wordId: [ids.get("Bahnhof")!],
    });
    expect(addWords.status).toBe(404);
    expect(addWords.body.code).toBe("COLLECTION_NOT_FOUND");

    const erase = await send(anna, "DELETE", "/collections/erase-word", {
      collectionId: col.id,
      wordId: ids.get("gut")!,
    });
    expect(erase.status).toBe(404);
    expect(erase.body.code).toBe("COLLECTION_NOT_REMOVE");

    const del = await send(anna, "DELETE", `/collections/${col.id}`);
    expect(del.status).toBe(404);
    expect(del.body.code).toBe("COLLECTION_NOT_REMOVE");

    // Nothing changed: same row, same words, the link is still there
    expect(await collectionRow(col.id)).toEqual(rowBefore!);
    expect(await wordIdsIn(col.id)).toEqual(wordsBefore);
    expect(await linkCount(anna.user.id, col.id)).toBe(1);

    const read = await send(anna, "GET", `/collections/${col.id}`);
    expect(read.status).toBe(200);
    expect(read.body.data).toMatchObject({ name: "Nur lesen", owner: false });
  });
});
