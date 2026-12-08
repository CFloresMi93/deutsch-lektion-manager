// Manual user overrides: PUT and DELETE /lexemes/:id/override (AC-CORR-01, 02, 03 and 07)
import { beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { senses } from "../../src/db/models/senses";
import { userOverrides } from "../../src/db/models/overrides";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedLexemes } from "../support/seed";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

let anna: User;
let bruno: User;
let senseIds: Map<string, string>;
let lexemeIds: Map<string, string>;
let collectionId: string;

async function call(user: User, method: string, path: string, body?: unknown) {
  const res = await apiRequest(path, {
    method,
    headers: { ...user.headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

const put = (user: User, lemma: string, body: unknown) =>
  call(user, "PUT", `/lexemes/${lexemeIds.get(lemma)}/override`, body);
const remove = (user: User, lemma: string) => call(user, "DELETE", `/lexemes/${lexemeIds.get(lemma)}/override`);
const getLexeme = (user: User, lemma: string) => call(user, "GET", `/lexemes/${lexemeIds.get(lemma)}`);

async function patchOf(user: User, lemma: string) {
  const [row] = await db
    .select({ patch: userOverrides.patch })
    .from(userOverrides)
    .where(and(eq(userOverrides.userId, user.user.id), eq(userOverrides.lexemeId, lexemeIds.get(lemma)!)));
  return row?.patch ?? null;
}

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
  bruno = await createUserWithApiKey("Bruno");
  ({ senseIds, lexemeIds } = await seedLexemes());
  collectionId = (await createCollection(anna.user.id, "Gesundheit", [senseIds.get("Arzt")!])).id;
});

describe("AC-CORR-01: an override is seen only by its author", () => {
  const corrected = ["médico", "doctor", "facultativo"];

  test("PUT changes the translations of Arzt with the shape of override-manual.json", async () => {
    // apiRequest compares every key with specs/ejemplos-api/override-manual.json
    const res = await put(anna, "Arzt", { senses: [{ id: senseIds.get("Arzt"), translations: corrected }] });
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Override saved");
    expect(res.body.data.overridden).toBe(true);
    expect(res.body.data.senses[0].translations).toEqual(corrected);
    expect(res.body.data.noun.plural).toBe("Ärzte");
  });

  test("A sees the correction in GET /lexemes/:id, /words/search and /collections/:id", async () => {
    const lexeme = await getLexeme(anna, "Arzt");
    expect(lexeme.body.data.overridden).toBe(true);
    expect(lexeme.body.data.senses[0].translations).toEqual(corrected);

    const search = await call(anna, "GET", "/words/search?q=arzt");
    const arzt = search.body.data.lexemes.find((l: any) => l.lemma === "Arzt");
    expect(arzt.overridden).toBe(true);
    expect(arzt.senses[0].translations).toEqual(corrected);

    const collection = await call(anna, "GET", `/collections/${collectionId}`);
    const [item] = collection.body.data.items;
    expect(item.lexeme.overridden).toBe(true);
    expect(item.sense.translations).toEqual(corrected);

    const items = await call(anna, "GET", `/collections/items?ids=${collectionId}`);
    expect(items.body.data.items[0].lexeme.overridden).toBe(true);
    expect(items.body.data.items[0].sense.translations).toEqual(corrected);
  });

  test("B gets the global translations with overridden false everywhere", async () => {
    const global = ["médico", "doctor"];
    const lexeme = await getLexeme(bruno, "Arzt");
    expect(lexeme.body.data.overridden).toBe(false);
    expect(lexeme.body.data.senses[0].translations).toEqual(global);

    const search = await call(bruno, "GET", "/words/search?q=arzt");
    const arzt = search.body.data.lexemes.find((l: any) => l.lemma === "Arzt");
    expect(arzt.overridden).toBe(false);
    expect(arzt.senses[0].translations).toEqual(global);

    const collection = await call(bruno, "GET", `/collections/${collectionId}`);
    expect(collection.body.data.items[0].lexeme.overridden).toBe(false);
    expect(collection.body.data.items[0].sense.translations).toEqual(global);
  });

  test("the global sense row is not changed", async () => {
    const [row] = await db.select().from(senses).where(eq(senses.id, senseIds.get("Arzt")!));
    expect(row!.translations).toEqual(["médico", "doctor"]);
  });
});

describe("AC-CORR-02: invalid content answers 400 INVALID_OVERRIDE and saves nothing", () => {
  test.each([
    ["a translation with «/»", { senses: [{ id: "Bus", translations: ["autobús/bus"] }] }],
    ["a plural with an article", { noun: { plural: "die Busse" } }],
  ])("%s", async (_, body: any) => {
    const input = body.senses ? { senses: [{ ...body.senses[0], id: senseIds.get("Bus") }] } : body;
    const res = await put(anna, "Bus", input);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_OVERRIDE");
    expect(await patchOf(anna, "Bus")).toBeNull();
    expect((await getLexeme(anna, "Bus")).body.data.overridden).toBe(false);
  });

  test("the plural «die Ärzte» on an existing override keeps the previous patch", async () => {
    const before = await patchOf(anna, "Arzt");
    const res = await put(anna, "Arzt", { noun: { plural: "die Ärzte" } });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_OVERRIDE");
    expect(res.body.message).toContain("noun.plural");
    expect(await patchOf(anna, "Arzt")).toEqual(before);
  });

  test("a sense of another lexeme or a grammar object of another pos is rejected", async () => {
    const otherSense = await put(anna, "Bus", { senses: [{ id: senseIds.get("Arzt"), translations: ["médico"] }] });
    expect(otherSense.status).toBe(400);
    expect(otherSense.body.code).toBe("INVALID_OVERRIDE");
    const wrongPos = await put(anna, "Bus", { verb: { auxiliary: "sein" } });
    expect(wrongPos.status).toBe(400);
    expect(wrongPos.body.code).toBe("INVALID_OVERRIDE");
    expect(await patchOf(anna, "Bus")).toBeNull();
  });
});

describe("AC-CORR-03: successive PUTs accumulate in the same patch", () => {
  test("plural first, translations second", async () => {
    const zug = senseIds.get("Zug")!;
    expect((await put(bruno, "Zug", { noun: { plural: "Zügen" } })).status).toBe(200);
    const res = await put(bruno, "Zug", { senses: [{ id: zug, translations: ["tren", "ferrocarril"] }] });
    expect(res.status).toBe(200);
    expect(res.body.data.noun.plural).toBe("Zügen");
    expect(res.body.data.senses[0].translations).toEqual(["tren", "ferrocarril"]);
    expect(await patchOf(bruno, "Zug")).toEqual({
      noun: { plural: "Zügen" },
      senses: { [zug]: { translations: ["tren", "ferrocarril"] } },
    });
    // Anna does not see Bruno's correction
    expect((await getLexeme(anna, "Zug")).body.data.overridden).toBe(false);
  });

  test("a note is set, kept by later PUTs and removed with an empty string", async () => {
    const zug = senseIds.get("Zug")!;
    let res = await put(bruno, "Zug", { senses: [{ id: zug, note: "medio de transporte" }] });
    expect(res.body.data.senses[0].note).toBe("medio de transporte");
    res = await put(bruno, "Zug", { senses: [{ id: zug, translations: ["tren"], note: null }] });
    expect(res.body.data.senses[0].note).toBe("medio de transporte");
    res = await put(bruno, "Zug", { senses: [{ id: zug, note: "" }] });
    expect(res.body.data.senses[0].note).toBeNull();
  });

  test("a patch back to the global values leaves no override", async () => {
    const original = (await getLexeme(anna, "Leute")).body.data;
    const leute = senseIds.get("Leute")!;
    expect((await put(anna, "Leute", { senses: [{ id: leute, translations: ["personas"] }] })).body.data.overridden).toBe(true);
    const res = await put(anna, "Leute", { senses: [{ id: leute, translations: original.senses[0].translations }] });
    expect(res.status).toBe(200);
    expect(res.body.data.overridden).toBe(false);
    expect(await patchOf(anna, "Leute")).toBeNull();
  });
});

describe("AC-CORR-07: the patch never changes lemma, pos, reflexive or a sense's preposition", () => {
  test.each([
    ["lemma", () => ({ lemma: "Ärztin" })],
    ["pos", () => ({ pos: "verb" })],
    ["reflexive", () => ({ senses: [{ id: senseIds.get("warten"), reflexive: "accusative" }] })],
    ["preposition", () => ({ senses: [{ id: senseIds.get("warten"), preposition: { word: "für", case: "accusative" } }] })],
  ])("%s answers 400", async (_, body) => {
    const lemma = _ === "lemma" || _ === "pos" ? "Arzt" : "warten";
    const before = await patchOf(anna, lemma);
    const res = await put(anna, lemma, body());
    expect(res.status).toBe(400);
    expect(await patchOf(anna, lemma)).toEqual(before);
  });
});

describe("DELETE /lexemes/:id/override", () => {
  test("returns the global version; private senses in a collection are kept, the others deleted", async () => {
    const arztId = lexemeIds.get("Arzt")!;
    const [kept, dropped] = await db
      .insert(senses)
      .values([
        { lexemeId: arztId, order: 1, translations: ["galeno"], ownerUserId: anna.user.id },
        { lexemeId: arztId, order: 2, translations: ["matasanos"], ownerUserId: anna.user.id },
      ])
      .returning();
    await createCollection(anna.user.id, "Privado", [kept!.id]);

    const res = await remove(anna, "Arzt");
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Override removed");
    expect(res.body.data.overridden).toBe(false);
    expect(res.body.data.senses.map((s: any) => s.translations)).toEqual([["médico", "doctor"], ["galeno"]]);
    expect(await patchOf(anna, "Arzt")).toBeNull();
    const left = await db.select({ id: senses.id }).from(senses).where(eq(senses.id, dropped!.id));
    expect(left).toHaveLength(0);
  });

  test("unknown lexeme answers 404 NOT_FOUND on PUT and DELETE", async () => {
    const path = "/lexemes/00000000-0000-4000-8000-000000000000/override";
    expect((await call(anna, "DELETE", path)).body.code).toBe("NOT_FOUND");
    const res = await call(anna, "PUT", path, { noun: { plural: "Häuser" } });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
  });
});
