// AC-CONTRATO-08 (v1): the grouped words of POST /words/enrich are described
// with their shape, and real grouped words (all word types, a verb with a fixed
// preposition) match the contract schema.
import { beforeAll, describe, expect, test } from "bun:test";
import { groupedWordsSchema } from "../../src/contract/schemas";
import { wordsService } from "../../src/services/words.service";
import { useFreshDatabase } from "../support/pglite-client";
import { seedWords } from "../support/seed";

const ROOT = new URL("../..", import.meta.url).pathname;
const doc: any = await Bun.file(`${ROOT}contract/openapi.json`).json();

const GROUPS = [
  "nouns",
  "verbs",
  "adjectives",
  "adverbs",
  "prepositions",
  "conjunctions",
  "pronouns",
  "articles",
  "prefixes",
  "unknown",
];

let body: any;

beforeAll(async () => {
  await useFreshDatabase();
  const ids = await seedWords();
  // The same grouping the enrichment route answers with, in its JSON form
  body = { data: JSON.parse(JSON.stringify(await wordsService.getCompleteWordsByIds([...ids.values()]))) };
});

describe("AC-CONTRATO-08: grouped words in the contract", () => {
  test("WordEnrichment points to GroupedWords with every group", () => {
    const schema = doc.paths["/words/enrich"].post.responses["200"].content["application/json"].schema;
    expect(schema.properties.data).toEqual({ $ref: "#/components/schemas/WordEnrichment" });
    expect(doc.components.schemas.WordEnrichment.properties.words).toEqual({ $ref: "#/components/schemas/GroupedWords" });

    const grouped = doc.components.schemas.GroupedWords;
    expect(Object.keys(grouped.properties).sort()).toEqual([...GROUPS].sort());
    expect(grouped.required.sort()).toEqual([...GROUPS].sort());
    expect(grouped.properties.verbs.items).toEqual({ $ref: "#/components/schemas/Verb" });
  });

  test("each type declares its own fields", () => {
    const fields = (name: string) => Object.keys(doc.components.schemas[name].properties).sort();
    const base = ["id", "meanings", "word"];
    expect(fields("Noun")).toEqual([...base, "gender", "isNDeclension", "plural"].sort());
    expect(fields("Verb")).toEqual(
      [...base, "auxiliary", "isSeparable", "perfectParticiple", "prefix", "present3sg",
        "preterite3sg", "reflexive", "verbPrepositions", "verbType"].sort(),
    );
    expect(fields("VerbPreposition")).toEqual(
      ["fixedCase", "governedCase", "meaning", "originalMeaning", "prepositionId", "verbId", "word"],
    );
    expect(fields("Adjective")).toEqual([...base, "comparative", "isIrregular", "superlative"].sort());
    expect(fields("Preposition")).toEqual([...base, "governedCase"].sort());
    expect(fields("Conjunction")).toEqual([...base, "effectOnSyntax"].sort());
    expect(fields("PlainWord")).toEqual(base);
  });

  test("real grouped words with every seeded type match the contract schema", () => {
    const parsed = groupedWordsSchema.safeParse(body.data);
    expect(parsed.error?.message).toBeUndefined();

    for (const group of ["nouns", "verbs", "adjectives", "adverbs", "prepositions", "conjunctions"]) {
      expect(body.data[group].length).toBeGreaterThan(0);
    }
    const verb = body.data.verbs.find((v: any) => v.word === "interessieren");
    expect(verb.verbPrepositions).toEqual([
      expect.objectContaining({ word: "für", governedCase: "accusative", fixedCase: "accusative" }),
    ]);
  });

  test("a response with a wrong field does not match", () => {
    const broken = structuredClone(body);
    broken.data.nouns[0].gender = "x";
    expect(groupedWordsSchema.safeParse(broken.data).success).toBe(false);
    const missing = structuredClone(body);
    delete missing.data.prefixes;
    expect(groupedWordsSchema.safeParse(missing.data).success).toBe(false);
  });
});
