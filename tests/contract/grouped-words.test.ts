// AC-CONTRATO-08: GET /words/by-collections is described with its grouped
// shape, and a real response (all word types, a verb with a fixed preposition)
// matches the contract schema.
import { beforeAll, describe, expect, test } from "bun:test";
import { contractRoutes } from "../../src/contract/routes";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedWords } from "../support/seed";
import { call } from "../support/route-cases";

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
let status: number;

beforeAll(async () => {
  await useFreshDatabase();
  const ids = await seedWords();
  const { headers, user } = await createUserWithApiKey("Grouped");
  const collection = await createCollection(user.id, "Todo", [...ids.values()]);
  const res = await call("GET", `/words/by-collections?ids=${collection.id}`, { headers });
  status = res.status;
  body = await res.json();
});

describe("AC-CONTRATO-08: grouped words in the contract", () => {
  test("the 200 response points to GroupedWords with every group", () => {
    const schema = doc.paths["/words/by-collections"].get.responses["200"].content["application/json"].schema;
    expect(schema.properties.data).toEqual({ $ref: "#/components/schemas/GroupedWords" });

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

  test("a real response with every seeded type matches the contract schema", () => {
    expect(status).toBe(200);
    const route = contractRoutes.find((r) => r.method === "GET" && r.path === "/words/by-collections")!;
    const parsed = route.responses[200]!.schema.safeParse(body);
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
    const route = contractRoutes.find((r) => r.method === "GET" && r.path === "/words/by-collections")!;
    const broken = structuredClone(body);
    broken.data.nouns[0].gender = "x";
    expect(route.responses[200]!.schema.safeParse(broken).success).toBe(false);
    const missing = structuredClone(body);
    delete missing.data.prefixes;
    expect(route.responses[200]!.schema.safeParse(missing).success).toBe(false);
  });
});
