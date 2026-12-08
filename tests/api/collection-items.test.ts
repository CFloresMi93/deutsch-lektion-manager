// Collection items v2: GET /collections/items, POST /collections/:id/items and
// DELETE /collections/:id/items/:senseId (AC-DICC-05 to AC-DICC-08)
import { beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { collectionItems } from "../../src/db/models/collections";
import { senses } from "../../src/db/models/senses";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedLexemes } from "../support/seed";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

let anna: User;
let bruno: User;
let clara: User;
let ids: Map<string, string>;
let lexemeIds: Map<string, string>;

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

const sense = (key: string) => ids.get(key)!;

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
  bruno = await createUserWithApiKey("Bruno");
  clara = await createUserWithApiKey("Clara");
  ({ senseIds: ids, lexemeIds } = await seedLexemes());
});

describe("AC-DICC-05: GET /collections/items", () => {
  test("items of A, then of B, each with its collectionId; unknown ids are ignored", async () => {
    const a = await createCollection(anna.user.id, "A", [sense("krank"), sense("Arzt")]);
    const b = await createCollection(bruno.user.id, "B", [sense("mit")]);
    const unknown = crypto.randomUUID();

    const res = await send(anna, "GET", `/collections/items?ids=${b.id},${unknown},${a.id}`);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Items found");
    expect(res.body.data.items.map((i: any) => [i.collectionId, i.sense.id])).toEqual([
      [b.id, sense("mit")],
      [a.id, sense("krank")],
      [a.id, sense("Arzt")],
    ]);
    expect(res.body.data.items[1].lexeme).toMatchObject({ lemma: "krank", pos: "adjective" });
    expect(res.body.data.items[1].lexeme.senses).toBeUndefined();
  });

  test("only unknown ids answer an empty list", async () => {
    const res = await send(anna, "GET", `/collections/items?ids=${crypto.randomUUID()}`);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([]);
  });

  test("0 ids, more than 50 ids or a non-UUID id answer 400", async () => {
    const fiftyOne = Array.from({ length: 51 }, () => crypto.randomUUID()).join(",");
    const fifty = Array.from({ length: 50 }, () => crypto.randomUUID()).join(",");
    for (const query of ["", "?ids=", "?ids=,", `?ids=${fiftyOne}`, "?ids=not-a-uuid"]) {
      const res = await send(anna, "GET", `/collections/items${query}`);
      expect(res.status).toBe(400);
    }
    expect((await send(anna, "GET", `/collections/items?ids=${fifty}`)).status).toBe(200);
  });
});

describe("AC-DICC-06: POST /collections/:id/items", () => {
  test("adds two senses in order, repeating adds nothing, no duplicates", async () => {
    const col = await createCollection(anna.user.id, "Add two");
    const senseIds = [sense("verlassen.confiar"), sense("Arzt")];

    const first = await send(anna, "POST", `/collections/${col.id}/items`, { senseIds });
    expect(first.status).toBe(200);
    expect(first.body.message).toBe("Items added");
    expect(first.body.data.items.map((i: any) => i.sense.id)).toEqual(senseIds);
    expect(first.body.data.items[0]).toMatchObject({
      collectionId: col.id,
      lexeme: { lemma: "verlassen" },
      sense: { preposition: { word: "auf" } },
    });

    const again = await send(anna, "POST", `/collections/${col.id}/items`, { senseIds });
    expect(again.status).toBe(200);
    expect(again.body.data.items).toEqual([]);
    expect(await senseIdsIn(col.id)).toEqual([...senseIds].sort());

    // A mix returns only the new one; duplicates inside the request count once
    const mixed = await send(anna, "POST", `/collections/${col.id}/items`, {
      senseIds: [sense("Arzt"), sense("krank"), sense("krank")],
    });
    expect(mixed.body.data.items.map((i: any) => i.sense.id)).toEqual([sense("krank")]);

    const detail = await send(anna, "GET", `/collections/${col.id}`);
    expect(detail.body.data.items.map((i: any) => i.sense.id)).toEqual([...senseIds, sense("krank")]);
    expect(detail.body.data.collection.wordCount).toBe(3);
  });

  test("an unknown sense answers 400 UNKNOWN_SENSE and adds none of the list", async () => {
    const col = await createCollection(anna.user.id, "Unknown", [sense("mit")]);

    const res = await send(anna, "POST", `/collections/${col.id}/items`, {
      senseIds: [sense("Arzt"), crypto.randomUUID()],
    });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Unknown sense", code: "UNKNOWN_SENSE" });
    expect(await senseIdsIn(col.id)).toEqual([sense("mit")]);
  });

  test("0 or more than 100 senses, or a non-UUID, answer 400", async () => {
    const col = await createCollection(anna.user.id, "Bad input");
    const many = Array.from({ length: 101 }, () => crypto.randomUUID());
    for (const body of [{ senseIds: [] }, { senseIds: many }, { senseIds: ["x"] }, {}]) {
      expect((await send(anna, "POST", `/collections/${col.id}/items`, body)).status).toBe(400);
    }
    expect(await senseIdsIn(col.id)).toEqual([]);
  });

  test("a missing collection answers 404", async () => {
    const res = await send(anna, "POST", `/collections/${crypto.randomUUID()}/items`, { senseIds: [sense("Arzt")] });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("COLLECTION_NOT_FOUND");
  });
});

describe("AC-DICC-07: private senses", () => {
  test("only the owner can add it; a third user reading the collection sees it", async () => {
    const [privateSense] = await db
      .insert(senses)
      .values({
        lexemeId: lexemeIds.get("Arzt")!,
        order: 5,
        translations: ["matasanos"],
        ownerUserId: anna.user.id,
      })
      .returning();
    const annaCol = await createCollection(anna.user.id, "Mine with private");
    const brunoCol = await createCollection(bruno.user.id, "Bruno tries");

    const added = await send(anna, "POST", `/collections/${annaCol.id}/items`, { senseIds: [privateSense!.id] });
    expect(added.status).toBe(200);
    expect(added.body.data.items[0].sense).toMatchObject({ id: privateSense!.id, private: true });

    const refused = await send(bruno, "POST", `/collections/${brunoCol.id}/items`, {
      senseIds: [sense("krank"), privateSense!.id],
    });
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe("UNKNOWN_SENSE");
    expect(await senseIdsIn(brunoCol.id)).toEqual([]);

    const read = await send(clara, "GET", `/collections/${annaCol.id}`);
    expect(read.body.data.items.map((i: any) => i.sense)).toEqual([
      expect.objectContaining({ id: privateSense!.id, translations: ["matasanos"], private: true }),
    ]);
    const items = await send(clara, "GET", `/collections/items?ids=${annaCol.id}`);
    expect(items.body.data.items).toHaveLength(1);
  });
});

describe("AC-DICC-08: DELETE /collections/:id/items/:senseId", () => {
  test("answers { removed: true }, the sense disappears and repeating answers 404", async () => {
    const col = await createCollection(anna.user.id, "Remove", [sense("Arzt"), sense("krank")]);

    const res = await send(anna, "DELETE", `/collections/${col.id}/items/${sense("Arzt")}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "Item removed", data: { removed: true } });
    expect(await senseIdsIn(col.id)).toEqual([sense("krank")]);

    const again = await send(anna, "DELETE", `/collections/${col.id}/items/${sense("Arzt")}`);
    expect(again.status).toBe(404);
    expect(again.body.code).toBe("NOT_FOUND");
    expect(await senseIdsIn(col.id)).toEqual([sense("krank")]);
  });

  test("non-UUID ids answer 400", async () => {
    const col = await createCollection(anna.user.id, "Bad ids");
    expect((await send(anna, "DELETE", `/collections/${col.id}/items/abc`)).status).toBe(400);
    expect((await send(anna, "DELETE", `/collections/abc/items/${sense("Arzt")}`)).status).toBe(400);
  });
});
