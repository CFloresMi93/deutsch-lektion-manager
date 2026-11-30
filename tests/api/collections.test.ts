import { beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { userCollectionSaved } from "../../src/db/models/collections";
import { collectionsService } from "../../src/services/collections.service";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedWords } from "../support/seed";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

let anna: User;
let bruno: User;
let ids: Map<string, string>;

// Keys every GET /collections item had before AC-COL-06 added authorName.
const KEYS_BEFORE = ["collectionWords", "createdAt", "description", "id", "name", "owner", "userId", "wordCount"];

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
  ids = await seedWords();
});

describe("GET /collections authorName", () => {
  test("AC-COL-06: own collections carry the user's name, saved ones the author's", async () => {
    const annas = await createCollection(anna.user.id, "Anna's", [ids.get("Fenster")!]);
    const brunos = await createCollection(bruno.user.id, "Bruno's", [ids.get("gut")!]);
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
    expect(saved.wordCount).toBe(saved.collectionWords.length);
  });

  test("AC-COL-07: deleting a saved collection removes it and its link", async () => {
    const col = await createCollection(anna.user.id, "Short-lived", [ids.get("gut")!]);
    await collectionsService.addToMyFavourites(bruno.user.id, col.id);
    expect((await listCollections(bruno)).some((c) => c.id === col.id)).toBe(true);

    const del = await apiRequest(`/collections/${col.id}`, { method: "DELETE", headers: anna.headers });
    expect(del.status).toBe(200);

    expect((await listCollections(bruno)).some((c) => c.id === col.id)).toBe(false);
    expect((await savedLinks(bruno.user.id)).some((l) => l.collectionId === col.id)).toBe(false);
  });
});
