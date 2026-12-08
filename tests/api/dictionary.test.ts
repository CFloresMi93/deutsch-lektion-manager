// Dictionary v2: GET /words/search and GET /lexemes/:id (AC-DICC-01 to AC-DICC-03, AC-PRUEBAS-05)
import { beforeAll, describe, expect, test } from "bun:test";
import { db } from "../../src/lib/client";
import { senses } from "../../src/db/models/senses";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { fakeGemini } from "../support/fake-gemini";
import { seedLexemes } from "../support/seed";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

let anna: User;
let bruno: User;
let ids: Map<string, string>;
let lexemeIds: Map<string, string>;
let annaPrivateSense: string;

async function get(user: User, path: string) {
  const res = await apiRequest(path, { headers: user.headers });
  return { status: res.status, body: (await res.json()) as any };
}

const search = (user: User, q: string) => get(user, `/words/search?q=${encodeURIComponent(q)}`);
const lemmasOf = (body: any): string[] => body.data.lexemes.map((l: any) => l.lemma);

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
  bruno = await createUserWithApiKey("Bruno");
  ({ senseIds: ids, lexemeIds } = await seedLexemes());
  const [row] = await db
    .insert(senses)
    .values({ lexemeId: lexemeIds.get("Arzt")!, order: 5, translations: ["matasanos"], ownerUserId: anna.user.id })
    .returning();
  annaPrivateSense = row!.id;
});

describe("AC-DICC-01: GET /words/search", () => {
  test("bank returns both Bank lexemes (Bänke and Banken) with the shape of search-bank.json", async () => {
    // apiRequest also compares every key with specs/ejemplos-api/search-bank.json
    const res = await search(anna, "bank");
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Words found");
    const banks = res.body.data.lexemes.filter((l: any) => l.lemma === "Bank");
    expect(banks.map((l: any) => l.noun.plural)).toEqual(["Bänke", "Banken"]);
    expect(res.body.data.lexemes.slice(0, 2)).toEqual(banks);
    expect(banks.map((l: any) => l.senses.map((s: any) => s.id))).toEqual([[ids.get("Bank.banco")], [ids.get("Bank.entidad")]]);
  });

  test("medico finds Arzt through its translation «médico» (accents ignored)", async () => {
    const res = await search(anna, "medico");
    expect(res.status).toBe(200);
    expect(lemmasOf(res.body)[0]).toBe("Arzt");
  });

  test("umlauts can be typed as ae/oe/ue and the search is case-insensitive", async () => {
    expect(lemmasOf((await search(anna, "fuer")).body)[0]).toBe("für");
    expect(lemmasOf((await search(anna, "FÜR")).body)[0]).toBe("für");
    expect(lemmasOf((await search(anna, "ESTACIÓN")).body)[0]).toBe("Bahnhof");
  });

  test("exact lemma first, then prefixes, then lemmas containing it", async () => {
    const lemmas = lemmasOf((await search(anna, "bahn")).body);
    expect(lemmas.slice(0, 3)).toEqual(["Bahn", "Bahnhof", "Autobahn"]);
  });

  test("a translation is found by prefix (autobu → autobús)", async () => {
    expect(lemmasOf((await search(anna, "autobu")).body)[0]).toBe("Bus");
  });

  test("at most 20 lexemes", async () => {
    const res = await search(anna, "en");
    expect(res.status).toBe(200);
    expect(res.body.data.lexemes.length).toBeLessThanOrEqual(20);
  });

  test("nothing found answers 200 with an empty list", async () => {
    const res = await search(anna, "xyzqw");
    expect(res.status).toBe(200);
    expect(res.body.data.lexemes).toEqual([]);
  });

  test("another user's private translation finds nothing and private senses stay hidden", async () => {
    expect(lemmasOf((await search(bruno, "matasanos")).body)).not.toContain("Arzt");
    const own = await search(anna, "matasanos");
    expect(lemmasOf(own.body)[0]).toBe("Arzt");
    expect(own.body.data.lexemes[0].senses.map((s: any) => s.id)).toContain(annaPrivateSense);

    const brunoArzt = (await search(bruno, "arzt")).body.data.lexemes[0];
    expect(brunoArzt.senses.map((s: any) => s.id)).toEqual([ids.get("Arzt")]);
  });
});

describe("AC-PRUEBAS-05: pg_trgm search on PGlite", () => {
  test("q=bahn returns the lexemes whose lemma contains «bahn»", async () => {
    const res = await search(anna, "bahn");
    expect(res.status).toBe(200);
    const lemmas = lemmasOf(res.body);
    expect(lemmas).toEqual(expect.arrayContaining(["Bahn", "Bahnhof", "Autobahn"]));
    expect(lemmas.every((l) => l.toLowerCase().includes("bahn"))).toBe(true);
  });

  test("a misspelled lemma is still found by trigram similarity", async () => {
    expect(lemmasOf((await search(anna, "bahnhoff")).body)).toContain("Bahnhof");
  });
});

describe("AC-DICC-02: invalid queries never reach the AI", () => {
  test("q=a (under 2 characters), a missing q and over 60 characters answer 400", async () => {
    fakeGemini.reset();
    for (const path of ["/words/search?q=a", "/words/search", `/words/search?q=${"a".repeat(61)}`, "/words/search?q=%20b%20"]) {
      expect((await get(anna, path)).status, path).toBe(400);
    }
    await search(anna, "zzzzzz");
    expect(fakeGemini.calls).toHaveLength(0);
  });
});

describe("AC-DICC-03: GET /lexemes/:id", () => {
  test("returns the lexeme with its senses", async () => {
    const res = await get(anna, `/lexemes/${lexemeIds.get("verlassen")}`);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Lexeme found");
    expect(res.body.data.lemma).toBe("verlassen");
    expect(res.body.data.senses.map((s: any) => s.id)).toEqual([ids.get("verlassen.abandonar"), ids.get("verlassen.confiar")]);
    expect(res.body.data.senses[res.body.data.senses.length - 1].preposition).toMatchObject({ word: "auf", case: "accusative" });
  });

  test("an unknown id answers 404 NOT_FOUND", async () => {
    const res = await get(anna, `/lexemes/${crypto.randomUUID()}`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
  });

  test("another user's private sense is not in its senses; the owner sees it", async () => {
    const path = `/lexemes/${lexemeIds.get("Arzt")}`;
    const forBruno = await get(bruno, path);
    expect(forBruno.body.data.senses.map((s: any) => s.id)).toEqual([ids.get("Arzt")]);

    const forAnna = await get(anna, path);
    expect(forAnna.body.data.senses.map((s: any) => [s.id, s.private])).toEqual([
      [ids.get("Arzt"), false],
      [annaPrivateSense, true],
    ]);
  });
});
