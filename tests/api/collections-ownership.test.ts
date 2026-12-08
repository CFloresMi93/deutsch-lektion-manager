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
});

describe("reading someone else's collection (AC-COL-05)", () => {
  test("another user reads the collection with owner: false and its items", async () => {
    const col = await createCollection(author.user.id, "Anna's shared", [ids.get("mit")!, ids.get("fahren.ir")!], "Verkehr");

    const res = await apiRequest(`/collections/${col.id}`, { headers: other.headers });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.collection).toMatchObject({ id: col.id, userId: author.user.id, name: "Anna's shared", owner: false });
    expect(body.data.items.map((item: any) => item.sense.id)).toEqual([ids.get("mit"), ids.get("fahren.ir")]);

    // The author sees the same collection as owner
    const mine = (await (await apiRequest(`/collections/${col.id}`, { headers: author.headers })).json()) as any;
    expect(mine.data.collection.owner).toBe(true);
  });
});
