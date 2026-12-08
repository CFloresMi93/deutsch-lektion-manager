// AC-COM-05..08 and AC-COM-11: POST/DELETE /collections/:id/save
import { beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { collections, collectionItems, userCollectionSaved } from "../../src/db/models/collections";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedLexemes } from "../support/seed";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

let anna: User;
let bruno: User;
let ids: Map<string, string>;

async function send(method: string, path: string, headers: Record<string, string> = {}) {
  const res = await apiRequest(path, { method, headers });
  return { status: res.status, body: (await res.json()) as any };
}

const save = (user: User, id: string) => send("POST", `/collections/${id}/save`, user.headers);
const unsave = (user: User, id: string) => send("DELETE", `/collections/${id}/save`, user.headers);

async function myCollections(user: User) {
  const { status, body } = await send("GET", "/collections", user.headers);
  expect(status).toBe(200);
  return body.data as any[];
}

async function communityItem(user: User, id: string) {
  const { status, body } = await send("GET", "/collections/community?limit=50", user.headers);
  expect(status).toBe(200);
  return (body.data.items as any[]).find((i) => i.id === id);
}

async function linkRows(userId: string, collectionId: string) {
  return db
    .select()
    .from(userCollectionSaved)
    .where(and(eq(userCollectionSaved.userId, userId), eq(userCollectionSaved.collectionId, collectionId)));
}

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
  bruno = await createUserWithApiKey("Bruno");
  ({ senseIds: ids } = await seedLexemes());
});

describe("POST /collections/:id/save", () => {
  test("AC-COM-05: the saved collection shows in GET /collections (owner: false) and community (saved: true)", async () => {
    const col = await createCollection(bruno.user.id, "Jerga del Oktoberfest", [
      ids.get("Leute")!,
      ids.get("Arzt")!,
    ]);
    expect((await communityItem(anna, col.id)).saved).toBe(false);

    const { status, body } = await save(anna, col.id);
    expect(status).toBe(200);
    expect(body.data).toMatchObject({
      id: col.id,
      userId: bruno.user.id,
      name: "Jerga del Oktoberfest",
      owner: false,
      authorName: "Bruno",
      wordCount: 2,
    });

    const listed = (await myCollections(anna)).find((c) => c.id === col.id);
    expect(listed).toMatchObject({ owner: false, authorName: "Bruno", wordCount: 2 });
    expect((await communityItem(anna, col.id)).saved).toBe(true);
    // Bruno does not see it as saved
    expect((await myCollections(bruno)).filter((c) => c.id === col.id)).toHaveLength(1);
  });

  test("AC-COM-06: saving twice answers 200 with the same body and keeps one row", async () => {
    const col = await createCollection(bruno.user.id, "Twice", [ids.get("krank")!]);
    const first = await save(anna, col.id);
    const second = await save(anna, col.id);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.data).toEqual(first.body.data);
    expect(await linkRows(anna.user.id, col.id)).toHaveLength(1);
    expect((await myCollections(anna)).filter((c) => c.id === col.id)).toHaveLength(1);
  });

  test("AC-COM-07: own collection 400 OWN_COLLECTION, missing 404, non-UUID 400", async () => {
    const own = await createCollection(anna.user.id, "Mine");
    const ownRes = await save(anna, own.id);
    expect(ownRes.status).toBe(400);
    expect(ownRes.body.code).toBe("OWN_COLLECTION");
    expect(await linkRows(anna.user.id, own.id)).toHaveLength(0);

    const missing = await save(anna, MISSING_ID);
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe("COLLECTION_NOT_FOUND");

    const bad = await save(anna, "not-a-uuid");
    expect(bad.status).toBe(400);
  });
});

describe("DELETE /collections/:id/save", () => {
  test("AC-COM-08: removes the link only; repeating it answers 404", async () => {
    const col = await createCollection(bruno.user.id, "En la Oficina", [ids.get("Leute")!, ids.get("krank")!]);
    expect((await save(anna, col.id)).status).toBe(200);

    const { status, body } = await unsave(anna, col.id);
    expect(status).toBe(200);
    expect(body.data).toEqual({ userId: anna.user.id, collectionId: col.id });

    expect((await myCollections(anna)).some((c) => c.id === col.id)).toBe(false);
    expect((await communityItem(anna, col.id)).saved).toBe(false);
    expect(await linkRows(anna.user.id, col.id)).toHaveLength(0);

    // Bruno's collection and its words are untouched
    const [row] = await db.select().from(collections).where(eq(collections.id, col.id));
    expect(row?.name).toBe("En la Oficina");
    const words = await db.select().from(collectionItems).where(eq(collectionItems.collectionId, col.id));
    expect(words).toHaveLength(2);

    const again = await unsave(anna, col.id);
    expect(again.status).toBe(404);
    expect(again.body.code).toBe("SAVED_COLLECTION_NOT_FOUND");
  });

  test("never saved, missing and non-UUID ids", async () => {
    const col = await createCollection(bruno.user.id, "Never saved");
    expect((await unsave(anna, col.id)).status).toBe(404);
    expect((await unsave(anna, MISSING_ID)).status).toBe(404);
    expect((await unsave(anna, "123")).status).toBe(400);
    // the author cannot remove a link that does not exist either, and the collection stays
    expect((await unsave(bruno, col.id)).status).toBe(404);
    expect(await db.select().from(collections).where(eq(collections.id, col.id))).toHaveLength(1);
  });
});

describe("AC-COM-11: without x-api-key", () => {
  test("the three community routes answer 401", async () => {
    const col = await createCollection(bruno.user.id, "No key");
    expect((await send("GET", "/collections/community")).status).toBe(401);
    expect((await send("POST", `/collections/${col.id}/save`)).status).toBe(401);
    expect((await send("DELETE", `/collections/${col.id}/save`)).status).toBe(401);
  });
});
