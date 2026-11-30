import { beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { collectionWords } from "../../src/db/models/collections";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedWords } from "../support/seed";

type Author = Awaited<ReturnType<typeof createUserWithApiKey>>;

let author: Author;
let other: Author;
let ids: Map<string, string>;

const eraseWord = (headers: Record<string, string>, collectionId: string, wordId: string) =>
  apiRequest("/collections/erase-word", {
    method: "DELETE",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ collectionId, wordId }),
  });

const wordIdsIn = async (collectionId: string) =>
  (await db.select().from(collectionWords).where(eq(collectionWords.collectionId, collectionId)))
    .map((r) => r.wordId)
    .sort();

beforeAll(async () => {
  await useFreshDatabase();
  author = await createUserWithApiKey("Anna");
  other = await createUserWithApiKey("Bruno");
  ids = await seedWords();
});

describe("DELETE /collections/erase-word ownership", () => {
  test("AC-COL-01: another user gets 404 and the word stays", async () => {
    const fenster = ids.get("Fenster")!;
    const col = await createCollection(author.user.id, "Anna's", [fenster, ids.get("gut")!]);
    const before = await wordIdsIn(col.id);

    const res = await eraseWord(other.headers, col.id, fenster);
    expect(res.status).toBe(404);
    const body = (await res.json()) as any;

    // Same code and message as DELETE /collections/:id on a foreign collection
    const del = await apiRequest(`/collections/${col.id}`, { method: "DELETE", headers: other.headers });
    expect(del.status).toBe(404);
    const delBody = (await del.json()) as any;
    expect(body).toEqual({ message: delBody.message, code: delBody.code });
    expect(body.code).toBe("COLLECTION_NOT_REMOVE");

    expect(await wordIdsIn(col.id)).toEqual(before);
  });

  test("AC-COL-01: a collection that does not exist answers the same 404", async () => {
    const res = await eraseWord(other.headers, crypto.randomUUID(), ids.get("Fenster")!);
    expect(res.status).toBe(404);
    expect(((await res.json()) as any).code).toBe("COLLECTION_NOT_REMOVE");
  });

  test("AC-COL-02: the author removes the word and the others stay", async () => {
    const fenster = ids.get("Fenster")!;
    const gut = ids.get("gut")!;
    const col = await createCollection(author.user.id, "Anna's second", [fenster, gut]);

    const res = await eraseWord(author.headers, col.id, fenster);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.message).toBe("Word deleted successfully");
    expect(body.data).toEqual([{ collectionId: col.id, wordId: fenster }]);

    expect(await wordIdsIn(col.id)).toEqual([gut]);
  });

  test("AC-COL-03: the author removing a word not in the collection gets 404", async () => {
    const gut = ids.get("gut")!;
    const col = await createCollection(author.user.id, "Anna's third", [gut]);

    const res = await eraseWord(author.headers, col.id, ids.get("Fenster")!);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ message: "Word not found in collection", code: "WORD_NOT_IN_COLLECTION" });

    expect(await wordIdsIn(col.id)).toEqual([gut]);
  });
});
