// Sentence bank tables (specs/frases.md): links cascade from both sides and
// a sentence keeps 1 to 4 accepted answers.
import { beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { senses } from "../../src/db/models/senses";
import { sentenceSenses, sentences } from "../../src/db/models/sentences";
import { seedLexemes } from "../support/seed";
import { useFreshDatabase } from "../support/pglite-client";

let senseIds: Map<string, string>;

const newSentence = (accepted: string[]) =>
  db.insert(sentences).values({ de: "Der Bus kommt heute spät.", es: "El autobús llega tarde hoy.", template: "{N1} kommt heute spät.", slots: [], accepted }).returning();

beforeAll(async () => {
  await useFreshDatabase();
  ({ senseIds } = await seedLexemes());
});

describe("sentences tables", () => {
  test("served_count starts at 0 and deleting a sense removes its links only", async () => {
    const [sentence] = await newSentence(["Der Bus kommt heute spät."]);
    expect(sentence!.servedCount).toBe(0);
    const bus = senseIds.get("Bus")!;
    const arzt = senseIds.get("Arzt")!;
    await db.insert(sentenceSenses).values([{ sentenceId: sentence!.id, senseId: bus }, { sentenceId: sentence!.id, senseId: arzt }]);
    await db.delete(senses).where(eq(senses.id, arzt));
    const links = await db.select().from(sentenceSenses).where(eq(sentenceSenses.sentenceId, sentence!.id));
    expect(links.map((link) => link.senseId)).toEqual([bus]);
    await db.delete(sentences).where(eq(sentences.id, sentence!.id));
    expect(await db.select().from(sentenceSenses).where(eq(sentenceSenses.senseId, bus))).toEqual([]);
  });

  test("accepted must have 1 to 4 answers", async () => {
    await expect(newSentence([]).then((rows) => rows)).rejects.toThrow();
    await expect(newSentence(["a", "b", "c", "d", "e"]).then((rows) => rows)).rejects.toThrow();
  });
});
