import { beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { collections, collectionItems } from "../../src/db/models/collections";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedLexemes } from "../support/seed";

type Author = Awaited<ReturnType<typeof createUserWithApiKey>>;

let author: Author;
let other: Author;
let ids: Map<string, string>;

const senseIdsIn = async (collectionId: string) =>
  (await db.select().from(collectionItems).where(eq(collectionItems.collectionId, collectionId)))
    .map((r) => r.senseId)
    .sort();

const collectionRow = async (collectionId: string) =>
  (await db.select().from(collections).where(eq(collections.id, collectionId)))[0];

beforeAll(async () => {
  await useFreshDatabase();
  author = await createUserWithApiKey("Anna");
  other = await createUserWithApiKey("Bruno");
  ({ senseIds: ids } = await seedLexemes());
});

describe("writes on someone else's collection (AC-COL-04)", () => {
  test("PATCH /collections/:id: another user gets 404 and nothing changes", async () => {
    const col = await createCollection(author.user.id, "Anna's patch", [ids.get("krank")!], "Original");
    const before = await collectionRow(col.id);

    const res = await apiRequest(`/collections/${col.id}`, {
      method: "PATCH",
      headers: { ...other.headers, "content-type": "application/json" },
      body: JSON.stringify({ name: "Hijacked", description: null }),
    });
    expect(res.status).toBe(404);
    expect(((await res.json()) as any).code).toBe("COLLECTION_NOT_UPDATED");

    expect(await collectionRow(col.id)).toEqual(before!);
    expect(await senseIdsIn(col.id)).toEqual([ids.get("krank")!]);
  });

  test("DELETE /collections/:id: another user gets 404 and the collection stays", async () => {
    const col = await createCollection(author.user.id, "Anna's delete", [ids.get("krank")!, ids.get("Arzt")!]);
    const before = await collectionRow(col.id);
    const wordsBefore = await senseIdsIn(col.id);

    const res = await apiRequest(`/collections/${col.id}`, { method: "DELETE", headers: other.headers });
    expect(res.status).toBe(404);
    expect(((await res.json()) as any).code).toBe("COLLECTION_NOT_REMOVE");

    expect(await collectionRow(col.id)).toEqual(before!);
    expect(await senseIdsIn(col.id)).toEqual(wordsBefore);
  });

  test("POST /collections/:id/items: another user gets 404 and nothing is added", async () => {
    const col = await createCollection(author.user.id, "Anna's add", [ids.get("krank")!]);
    const before = await collectionRow(col.id);

    const res = await apiRequest(`/collections/${col.id}/items`, {
      method: "POST",
      headers: { ...other.headers, "content-type": "application/json" },
      body: JSON.stringify({ senseIds: [ids.get("Arzt")!] }),
    });
    expect(res.status).toBe(404);
    expect(((await res.json()) as any).code).toBe("COLLECTION_NOT_FOUND");

    expect(await collectionRow(col.id)).toEqual(before!);
    expect(await senseIdsIn(col.id)).toEqual([ids.get("krank")!]);
  });
});

describe("removing a sense from a collection (AC-COL-01 to AC-COL-03)", () => {
  const removeItem = (user: Author, collectionId: string, senseId: string) =>
    apiRequest(`/collections/${collectionId}/items/${senseId}`, { method: "DELETE", headers: user.headers });

  test("AC-COL-01: another user gets 404 and the sense stays", async () => {
    const col = await createCollection(author.user.id, "Anna's keep", [ids.get("krank")!, ids.get("Arzt")!]);
    const wordsBefore = await senseIdsIn(col.id);

    const res = await removeItem(other, col.id, ids.get("krank")!);
    expect(res.status).toBe(404);
    expect(((await res.json()) as any).code).toBe("COLLECTION_NOT_REMOVE");
    expect(await senseIdsIn(col.id)).toEqual(wordsBefore);
  });

  test("AC-COL-02: the author removes it and the others stay", async () => {
    const col = await createCollection(author.user.id, "Anna's remove", [ids.get("krank")!, ids.get("Arzt")!, ids.get("mit")!]);

    const res = await removeItem(author, col.id, ids.get("Arzt")!);
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data).toEqual({ removed: true });
    expect(await senseIdsIn(col.id)).toEqual([ids.get("krank")!, ids.get("mit")!].sort());
  });

  test("AC-COL-03: a sense not in the author's collection answers 404", async () => {
    const col = await createCollection(author.user.id, "Anna's missing", [ids.get("krank")!]);

    const res = await removeItem(author, col.id, ids.get("Arzt")!);
    expect(res.status).toBe(404);
    expect(((await res.json()) as any).code).toBe("NOT_FOUND");
    expect(await senseIdsIn(col.id)).toEqual([ids.get("krank")!]);
  });
});

describe("reading someone else's collection (AC-COL-05)", () => {
  test("another user reads the collection with owner: false and its items", async () => {
    const col = await createCollection(author.user.id, "Anna's shared", [ids.get("mit")!, ids.get("fahren.ir")!], "Verkehr");

    const res = await apiRequest(`/collections/${col.id}`, { headers: other.headers });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.collection).toMatchObject({ id: col.id, userId: author.user.id, name: "Anna's shared", owner: false });
    expect(body.data.items.map((item: any) => item.sense.id)).toEqual([ids.get("mit"), ids.get("fahren.ir")]);

    const items = (await (await apiRequest(`/collections/items?ids=${col.id}`, { headers: other.headers })).json()) as any;
    expect(items.data.items.map((item: any) => [item.collectionId, item.sense.id])).toEqual([
      [col.id, ids.get("mit")],
      [col.id, ids.get("fahren.ir")],
    ]);

    // The author sees the same collection as owner
    const mine = (await (await apiRequest(`/collections/${col.id}`, { headers: author.headers })).json()) as any;
    expect(mine.data.collection.owner).toBe(true);
  });
});
