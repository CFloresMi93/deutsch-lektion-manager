// AC-COM-09 and AC-COM-10: a saved (linked) collection reads live and cannot be edited
import { beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { collections, collectionItems, userCollectionSaved } from "../../src/db/models/collections";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedLexemes } from "../support/seed";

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

const senseIdsIn = async (collectionId: string) =>
  (await db.select().from(collectionItems).where(eq(collectionItems.collectionId, collectionId)))
    .map((r) => r.senseId)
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

/** Sense keys of a GET /collections/:id body, in item order. */
const itemKeys = (body: any) =>
  body.data.items.map((item: any) => [...ids].find(([, id]) => id === item.sense.id)?.[0]);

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
  ({ senseIds: ids } = await seedLexemes());
});

describe("AC-COM-09: a linked collection reads up to date", () => {
  test("Anna sees the word Bruno adds after she saved it, without saving again", async () => {
    const col = await linkedCollection("Reisen", ["mit"]);

    const before = await send(anna, "GET", `/collections/${col.id}`);
    expect(before.status).toBe(200);
    expect(itemKeys(before.body)).toEqual(["mit"]);

    // Bruno adds two senses; the link must read live
    const added = await send(bruno, "POST", `/collections/${col.id}/items`, {
      senseIds: ["fahren.ir", "Arzt"].map((w) => ids.get(w)!),
    });
    expect(added.status).toBe(200);

    const after = await send(anna, "GET", `/collections/${col.id}`);
    expect(after.status).toBe(200);
    expect(after.body.data.collection).toMatchObject({ id: col.id, userId: bruno.user.id, owner: false, wordCount: 3 });
    expect(itemKeys(after.body)).toEqual(["mit", "fahren.ir", "Arzt"]);

    const items = await send(anna, "GET", `/collections/items?ids=${col.id}`);
    expect(itemKeys(items.body)).toEqual(["mit", "fahren.ir", "Arzt"]);

    // GET /collections shows the new count, and the link was not recreated
    const mine = await send(anna, "GET", "/collections");
    expect(mine.body.data.find((c: any) => c.id === col.id)).toMatchObject({ owner: false, wordCount: 3 });
    expect(await linkCount(anna.user.id, col.id)).toBe(1);
  });

  test("a word Bruno erases disappears from Anna's view too", async () => {
    const col = await linkedCollection("Haus", ["Arzt", "krank"]);

    const removed = await send(bruno, "DELETE", `/collections/${col.id}/items/${ids.get("krank")!}`);
    expect(removed.status).toBe(200);

    const after = await send(anna, "GET", `/collections/${col.id}`);
    expect(itemKeys(after.body)).toEqual(["Arzt"]);
  });
});

describe("AC-COM-10: Anna cannot edit a linked collection", () => {
  test("PATCH, DELETE and the item routes answer 404 and change nothing", async () => {
    const col = await linkedCollection("Nur lesen", ["krank", "Arzt"]);
    const rowBefore = await collectionRow(col.id);
    const wordsBefore = await senseIdsIn(col.id);

    const patch = await send(anna, "PATCH", `/collections/${col.id}`, { name: "Mine now", description: null });
    expect(patch.status).toBe(404);
    expect(patch.body.code).toBe("COLLECTION_NOT_UPDATED");

    const del = await send(anna, "DELETE", `/collections/${col.id}`);
    expect(del.status).toBe(404);
    expect(del.body.code).toBe("COLLECTION_NOT_REMOVE");

    const add = await send(anna, "POST", `/collections/${col.id}/items`, { senseIds: [ids.get("mit")!] });
    expect(add.status).toBe(404);
    expect(add.body.code).toBe("COLLECTION_NOT_FOUND");

    const remove = await send(anna, "DELETE", `/collections/${col.id}/items/${ids.get("krank")!}`);
    expect(remove.status).toBe(404);
    expect(remove.body.code).toBe("COLLECTION_NOT_REMOVE");

    // Nothing changed: same row, same words, the link is still there
    expect(await collectionRow(col.id)).toEqual(rowBefore!);
    expect(await senseIdsIn(col.id)).toEqual(wordsBefore);
    expect(await linkCount(anna.user.id, col.id)).toBe(1);

    const read = await send(anna, "GET", `/collections/${col.id}`);
    expect(read.status).toBe(200);
    expect(read.body.data.collection).toMatchObject({ name: "Nur lesen", owner: false });
  });
});
