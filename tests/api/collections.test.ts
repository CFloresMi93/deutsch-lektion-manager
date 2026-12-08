import { beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { collectionItems, userCollectionSaved } from "../../src/db/models/collections";
import { senses } from "../../src/db/models/senses";
import { collectionsService } from "../../src/services/collections.service";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { addSensesToCollection, createCollection, seedLexemes } from "../support/seed";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

let anna: User;
let bruno: User;
let ids: Map<string, string>;

// Keys of the v2 `Collection` (specs/api-v2.md) except authorName, added by AC-COL-06.
const KEYS_BEFORE = ["createdAt", "description", "id", "name", "owner", "userId", "wordCount"];

const listCollections = async (user: User) => {
  const res = await apiRequest("/collections", { headers: user.headers });
  expect(res.status).toBe(200);
  return ((await res.json()) as any).data as any[];
};

const savedLinks = (userId: string) =>
  db.select().from(userCollectionSaved).where(eq(userCollectionSaved.userId, userId));

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
  bruno = await createUserWithApiKey("Bruno");
  ({ senseIds: ids } = await seedLexemes());
});

describe("GET /collections authorName", () => {
  test("AC-COL-06: own collections carry the user's name, saved ones the author's", async () => {
    const annas = await createCollection(anna.user.id, "Anna's", [ids.get("Arzt")!]);
    const brunos = await createCollection(bruno.user.id, "Bruno's", [ids.get("krank")!]);
    await collectionsService.addToMyFavourites(bruno.user.id, annas.id);

    const list = await listCollections(bruno);
    const own = list.find((c) => c.id === brunos.id);
    const saved = list.find((c) => c.id === annas.id);
    expect(own).toMatchObject({ owner: true, authorName: "Bruno" });
    expect(saved).toMatchObject({ owner: false, authorName: "Anna", userId: anna.user.id });

    const annaList = await listCollections(anna);
    expect(annaList.map((c) => [c.id, c.authorName])).toEqual([[annas.id, "Anna"]]);
  });

  test("AC-COL-08: the other fields are unchanged, only authorName is new", async () => {
    const list = await listCollections(bruno);
    expect(list.length).toBeGreaterThan(0);
    for (const item of list) {
      expect(Object.keys(item).sort()).toEqual([...KEYS_BEFORE, "authorName"].sort());
    }
    const saved = list.find((c) => !c.owner);
    expect(saved.wordCount).toBe(1);
  });

  test("AC-COL-07: deleting a saved collection removes it and its link", async () => {
    const col = await createCollection(anna.user.id, "Short-lived", [ids.get("krank")!]);
    await collectionsService.addToMyFavourites(bruno.user.id, col.id);
    expect((await listCollections(bruno)).some((c) => c.id === col.id)).toBe(true);

    const del = await apiRequest(`/collections/${col.id}`, { method: "DELETE", headers: anna.headers });
    expect(del.status).toBe(200);

    expect((await listCollections(bruno)).some((c) => c.id === col.id)).toBe(false);
    expect((await savedLinks(bruno.user.id)).some((l) => l.collectionId === col.id)).toBe(false);
  });
});

describe("AC-DICC-09: wordCount is the number of items", () => {
  test("GET /collections and GET /collections/community count collection_items", async () => {
    const col = await createCollection(anna.user.id, "Zählen", [ids.get("Arzt")!, ids.get("fahren.ir")!, ids.get("fahren.conducir")!]);
    const count = async () => (await listCollections(anna)).find((c) => c.id === col.id)?.wordCount;
    const communityCount = async () => {
      const res = await apiRequest("/collections/community?q=z%C3%A4hlen", { headers: bruno.headers });
      return ((await res.json()) as any).data.items.find((c: any) => c.id === col.id)?.wordCount;
    };
    expect(await count()).toBe(3);
    expect(await communityCount()).toBe(3);

    // Two senses of the same lexeme count as two; a removed item no longer counts
    await db
      .delete(collectionItems)
      .where(and(eq(collectionItems.collectionId, col.id), eq(collectionItems.senseId, ids.get("Arzt")!)));
    expect(await count()).toBe(2);
    expect(await communityCount()).toBe(2);

    await addSensesToCollection(col.id, [ids.get("krank")!]);
    expect(await count()).toBe(3);
    expect(await communityCount()).toBe(3);
  });
});

describe("GET /collections/:id returns { collection, items }", () => {
  test("items in addedAt order, each with its lexeme (no senses) and its sense", async () => {
    const example = (await Bun.file("specs/ejemplos-api/collection-detail.json").json()) as any;
    const keys = [ids.get("Arzt")!, ids.get("anrufen")!, ids.get("warten")!, ids.get("fahren.conducir")!];
    const col = await createCollection(anna.user.id, "Ir al médico", keys, "Vocabulario");

    const res = await apiRequest(`/collections/${col.id}`, { headers: bruno.headers });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(Object.keys(body.data).sort()).toEqual(Object.keys(example.body.data).sort());
    expect(Object.keys(body.data.collection).sort()).toEqual(Object.keys(example.body.data.collection).sort());
    expect(body.data.collection).toMatchObject({ id: col.id, owner: false, authorName: "Anna", wordCount: 4 });

    expect(body.data.items.map((item: any) => item.sense.id)).toEqual(keys);
    const exampleItem = example.body.data.items[0];
    for (const item of body.data.items) {
      expect(Object.keys(item).sort()).toEqual(Object.keys(exampleItem).sort());
      expect(Object.keys(item.lexeme).sort()).toEqual(Object.keys(exampleItem.lexeme).sort());
      expect(Object.keys(item.sense).sort()).toEqual(Object.keys(exampleItem.sense).sort());
      expect(item.collectionId).toBe(col.id);
    }
    expect(body.data.items[0].lexeme).toMatchObject({ lemma: "Arzt", noun: { plural: "Ärzte" }, verb: null });
    expect(body.data.items[2].sense.preposition).toMatchObject({ word: "auf", case: "accusative" });
    expect(body.data.items[3].sense).toMatchObject({ translations: ["conducir"], auxiliary: "haben", order: 1 });

    const [sense] = await db.select().from(senses).where(eq(senses.id, ids.get("Arzt")!));
    expect(sense?.translationsSearch).toBe("medico | doctor");
  });
});
