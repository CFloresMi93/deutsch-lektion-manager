// v2 vocabulary tables (specs/modelo-datos.md): unique key with signature,
// cascades and the search columns filled by the database.
import { beforeAll, describe, expect, test } from "bun:test";
import { eq, ilike, inArray } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { collectionItems } from "../../src/db/models/collections";
import { adjectiveForms, lexemes, nounForms, verbForms } from "../../src/db/models/lexemes";
import { senses } from "../../src/db/models/senses";
import { searchKey } from "../../src/lib/text";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedLexemes } from "../support/seed";
import { useFreshDatabase } from "../support/pglite-client";

let senseIds: Map<string, string>;
let lexemeIds: Map<string, string>;

/** Postgres error code of a rejected statement (drizzle wraps the driver error in `cause`). */
async function pgCode(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } };
    return e.cause?.code ?? e.code;
  }
  return "no error";
}

beforeAll(async () => {
  await useFreshDatabase();
  ({ senseIds, lexemeIds } = await seedLexemes());
});

describe("AC-MODELO-03: homographs and the unique key", () => {
  test("two nouns «Bank» with plural Bänke and Banken are stored; a third with the same gender and plural is rejected", async () => {
    const banks = await db
      .select({ signature: lexemes.signature, plural: nounForms.plural })
      .from(lexemes)
      .innerJoin(nounForms, eq(nounForms.lexemeId, lexemes.id))
      .where(eq(lexemes.lemma, "Bank"));
    expect(banks.map((b) => b.plural).sort()).toEqual(["Banken", "Bänke"]);
    expect(banks.map((b) => b.signature).sort()).toEqual(["e|Banken", "e|Bänke"]);

    expect(await pgCode(() => db.insert(lexemes).values({ lemma: "Bank", pos: "noun", signature: "e|Bänke" }))).toBe("23505");
    // Same lemma with another pos is a different lexeme
    const [other] = await db.insert(lexemes).values({ lemma: "Bank", pos: "other", signature: "" }).returning();
    expect(other?.id).toBeTruthy();
  });

  test("noun rows keep gender and plural coherent with number", async () => {
    const [lexeme] = await db.insert(lexemes).values({ lemma: "Ferien", pos: "noun", signature: "|Ferien" }).returning();
    expect(await pgCode(() => db.insert(nounForms).values({ lexemeId: lexeme!.id, gender: null, plural: "Ferien", number: "both" }))).toBe("23514");
    expect(await pgCode(() => db.insert(nounForms).values({ lexemeId: lexeme!.id, gender: "e", plural: null, number: "both" }))).toBe("23514");
    await db.insert(nounForms).values({ lexemeId: lexeme!.id, gender: null, plural: "Ferien", number: "plural" });
  });

  test("a sense with a preposition needs its case, and 1 to 3 translations", async () => {
    const lexemeId = lexemeIds.get("warten")!;
    const auf = lexemeIds.get("auf")!;
    expect(await pgCode(() => db.insert(senses).values({ lexemeId, translations: ["aguardar"], prepLexemeId: auf }))).toBe("23514");
    expect(await pgCode(() => db.insert(senses).values({ lexemeId, translations: [] }))).toBe("23514");
    expect(await pgCode(() => db.insert(senses).values({ lexemeId, translations: ["a", "b", "c", "d"] }))).toBe("23514");
  });
});

describe("AC-MODELO-05: cascades", () => {
  test("deleting a lexeme deletes its forms and senses, and those senses leave every collection", async () => {
    const { user } = await createUserWithApiKey();
    const fahren = lexemeIds.get("fahren")!;
    const fahrenSenses = [senseIds.get("fahren.ir")!, senseIds.get("fahren.conducir")!];
    const col = await createCollection(user.id, "Verkehr", [...fahrenSenses, senseIds.get("Arzt")!]);

    await db.delete(lexemes).where(eq(lexemes.id, fahren));

    expect(await db.select().from(verbForms).where(eq(verbForms.lexemeId, fahren))).toHaveLength(0);
    expect(await db.select().from(senses).where(inArray(senses.id, fahrenSenses))).toHaveLength(0);
    const items = await db.select().from(collectionItems).where(eq(collectionItems.collectionId, col.id));
    expect(items.map((i) => i.senseId)).toEqual([senseIds.get("Arzt")!]);
  });

  test("deleting a sense removes it from the collections that had it, and only that", async () => {
    const { user } = await createUserWithApiKey();
    const krank = senseIds.get("krank")!;
    const a = await createCollection(user.id, "A", [krank, senseIds.get("weil")!]);
    const b = await createCollection(user.id, "B", [krank]);

    await db.delete(senses).where(eq(senses.id, krank));

    const left = await db.select().from(collectionItems).where(inArray(collectionItems.collectionId, [a.id, b.id]));
    expect(left.map((i) => [i.collectionId, i.senseId])).toEqual([[a.id, senseIds.get("weil")!]]);
    // The lexeme and its grammar row stay
    expect(await db.select().from(adjectiveForms).where(eq(adjectiveForms.lexemeId, lexemeIds.get("krank")!))).toHaveLength(1);
  });
});

describe("AC-MODELO-08: search columns are filled by the database", () => {
  test("lemma_search on insert and update («Bänke» → «baenke»)", async () => {
    const [row] = await db.insert(lexemes).values({ lemma: "Bänke", pos: "noun", signature: "e|" }).returning();
    expect(row?.lemmaSearch).toBe("baenke");

    const [updated] = await db.update(lexemes).set({ lemma: "Straße" }).where(eq(lexemes.id, row!.id)).returning();
    expect(updated?.lemmaSearch).toBe("strasse");
  });

  test("translations_search on insert and update; «médico» is found searching «medico»", async () => {
    const lexemeId = lexemeIds.get("Arzt")!;
    const [sense] = await db.select().from(senses).where(eq(senses.id, senseIds.get("Arzt")!));
    expect(sense?.translations).toEqual(["médico", "doctor"]);
    expect(sense?.translationsSearch).toBe("medico | doctor");

    const found = await db.select({ id: senses.id }).from(senses).where(ilike(senses.translationsSearch, `%${searchKey("medico")}%`));
    expect(found.map((f) => f.id)).toContain(senseIds.get("Arzt")!);

    const [updated] = await db
      .update(senses)
      .set({ translations: ["¿Cómo?", "Señor  Müller."] })
      .where(eq(senses.id, senseIds.get("Arzt")!))
      .returning();
    expect(updated?.translationsSearch).toBe("como | señor mueller");
    expect(lexemeId).toBeTruthy();
  });

  test("the database search key equals searchKey() of src/lib/text.ts", async () => {
    const samples = ["Bänke", "ÄRZTE", "Fußgänger", "  ¡Médico!  ", "niño", "Übung…", "café crème", "éxito"];
    const [lexeme] = await db.insert(lexemes).values({ lemma: "Probe", pos: "other" }).returning();
    for (const [i, text] of samples.entries()) {
      const [row] = await db.insert(lexemes).values({ lemma: text, pos: "expression", signature: String(i) }).returning();
      expect(row?.lemmaSearch).toBe(searchKey(text));
      const [sense] = await db.insert(senses).values({ lexemeId: lexeme!.id, translations: [text] }).returning();
      expect(sense?.translationsSearch).toBe(searchKey(text));
    }
  });
});
