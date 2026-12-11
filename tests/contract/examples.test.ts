// AC-CONTRATO-08/09/10: the shared examples of specs/ejemplos-api/ against the
// contract. Each example validates against the schema of its route and status;
// routes not built yet are skipped (listed as skipped tests) until their task.
import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { z } from "zod";
import { contractRoutes } from "../../src/contract/routes";
import {
  aiJobAcceptedSchema,
  aiJobSchema,
  aiQuotaSchema,
  collectionItemSchema,
  lexemeSchema,
  sentenceSchema,
} from "../../src/contract/schemas";
import { createCollection, seedLexemes } from "../support/seed";
import { createUser, createUserWithApiKey } from "../support/auth";
import { useFreshDatabase } from "../support/pglite-client";
import {
  apiExamples,
  exampleKeyDifferences,
  keyDifferences,
  PENDING_V2_ROUTES,
} from "../support/api-examples";
import { apiRequest, assertMatchesExampleKeys, ContractMismatchError } from "../support/contract-request";

const ROOT = new URL("../..", import.meta.url).pathname;
const contractDoc: any = await Bun.file(`${ROOT}contract/openapi.json`).json();
const routeKey = (r: { method: string; path: string }) => `${r.method} ${r.path}`;
const contractByKey = new Map(contractRoutes.map((r) => [routeKey(r), r]));

const METHOD = "GET|POST|PUT|PATCH|DELETE";

/** `METHOD /path` routes quoted in a markdown fragment (query strings dropped). */
function routesIn(markdown: string): string[] {
  const routes = [...markdown.matchAll(new RegExp(`\`(${METHOD}) (/[^\`?\\s]*)`, "g"))].map((m) => `${m[1]} ${m[2]}`);
  // "`POST` y `DELETE /collections/:id/save`": a bare method shares the next path
  for (const m of markdown.matchAll(new RegExp(`\`(${METHOD})\` y \`(?:${METHOD}) (/[^\`?\\s]*)`, "g"))) {
    routes.push(`${m[1]} ${m[2]}`);
  }
  return [...new Set(routes)];
}

const V1_SECTION = "## Rutas de la v1 que siguen igual";

/**
 * Routes of specs/api-v2.md: the "Rutas" section, split into current and retired,
 * and the v1 routes that stay the same, taken from the example files their
 * section names (each example carries its `route`).
 */
const apiV2 = (() => {
  const spec = readFileSync(`${ROOT}specs/api-v2.md`, "utf8");
  const v1At = spec.indexOf(V1_SECTION);
  const examplesAt = spec.indexOf("## Ejemplos compartidos");
  const routesSection = spec.slice(spec.indexOf("## Rutas"), v1At);
  const retiredAt = routesSection.indexOf("### Rutas retiradas");
  const v1Files = [...new Set([...spec.slice(v1At, examplesAt).matchAll(/`([\w-]+\.json)`/g)].map((m) => m[1]!))];
  const v1Routes = [...new Set(v1Files.map((file) => apiExamples.find((e) => e.file === file)?.route ?? `missing example ${file}`))];
  return {
    routes: routesIn(routesSection.slice(0, retiredAt)),
    retired: routesIn(routesSection.slice(retiredAt)),
    v1Files,
    v1Routes,
  };
})();

/** Readable Zod issues: file, field path and message. */
function issuesOf(file: string, result: z.ZodSafeParseResult<unknown>) {
  if (result.success) return [];
  return result.error.issues.map((i) => `${file}: ${i.path.join(".") || "(root)"}: ${i.message}`);
}

describe("AC-CONTRATO-09: every shared example validates against its route and status", () => {
  for (const example of apiExamples) {
    const pendingTask = PENDING_V2_ROUTES[example.route];
    const name = `${example.file} (${example.route} -> ${example.status})`;

    if (!contractByKey.has(example.route) && pendingTask) {
      test.skip(`${name}: route not built yet, skipped until ${pendingTask}`, () => {});
      continue;
    }

    test(name, () => {
      const route = contractByKey.get(example.route);
      expect(route, `${example.file}: route ${example.route} is not in the contract`).toBeDefined();
      const response = route!.responses[example.status];
      expect(response, `${example.file}: status ${example.status} is not declared for ${example.route}`).toBeDefined();
      expect(issuesOf(example.file, response!.schema.safeParse(example.body))).toEqual([]);
    });
  }

  test("a pending route that is already in the contract must leave the pending list", () => {
    const built = Object.keys(PENDING_V2_ROUTES).filter((route) => contractByKey.has(route));
    expect(built).toEqual([]);
  });

  test("an example that does not fit names the file and the field", () => {
    const example = apiExamples.find((e) => e.file === "collection-detail.json")!;
    const body = structuredClone(example.body) as any;
    body.data.items[0].sense.order = "first";
    const schema = contractByKey.get(example.route)!.responses[200]!.schema;
    expect(issuesOf(example.file, schema.safeParse(body))).toEqual([
      "collection-detail.json: data.items.0.sense.order: Invalid input: expected number, received string",
    ]);
  });
});

describe("AC-CONTRATO-08: v2 shapes are reused contract components", () => {
  test("Lexeme, Sense, CollectionItem, Collection, Sentence, AiQuota and AiJob are in components.schemas", () => {
    const names = Object.keys(contractDoc.components.schemas);
    for (const name of ["Lexeme", "Sense", "CollectionItem", "Collection", "Sentence", "AiQuota", "AiJob"]) {
      expect(names).toContain(name);
    }
  });

  test("built v2 routes point to the components with $ref", () => {
    const detail = contractDoc.paths["/collections/{id}"].get.responses["200"].content["application/json"].schema;
    expect(JSON.stringify(detail)).toContain('"$ref":"#/components/schemas/CollectionDetail"');
    expect(JSON.stringify(contractDoc.components.schemas.CollectionDetail)).toContain("#/components/schemas/CollectionItem");
    expect(JSON.stringify(contractDoc.components.schemas.CollectionItem)).toContain("#/components/schemas/Sense");
    expect(JSON.stringify(contractDoc.components.schemas.Sentence)).toContain("#/components/schemas/SentenceSlot");
  });

  test("every route of specs/api-v2.md is in the contract or pending with its task, and every example route is one of them", () => {
    expect(apiV2.routes.length).toBeGreaterThanOrEqual(26);
    const missing = apiV2.routes.filter((r) => !contractByKey.has(r) && !PENDING_V2_ROUTES[r]);
    expect(missing).toEqual([]);
    const known = new Set([...apiV2.routes, ...apiV2.v1Routes]);
    expect(apiExamples.filter((e) => !known.has(e.route)).map((e) => `${e.file}: ${e.route}`)).toEqual([]);
  });

  test("the v1 routes that stay the same have their example, are in the contract and are not retired", () => {
    expect(apiV2.v1Files).toHaveLength(8);
    const files = new Set(apiExamples.map((e) => e.file));
    expect(apiV2.v1Files.filter((f) => !files.has(f))).toEqual([]);
    expect(apiV2.v1Routes).toHaveLength(8);
    expect(apiV2.v1Routes.filter((r) => !contractByKey.has(r))).toEqual([]);
    expect(apiV2.v1Routes.filter((r) => apiV2.retired.includes(r))).toEqual([]);
  });

  test("no retired route of specs/api-v2.md is in the contract", () => {
    expect(apiV2.retired).toHaveLength(9);
    expect(apiV2.retired.filter((r) => contractByKey.has(r))).toEqual([]);
  });

  test("the example test skips only pending routes of specs/api-v2.md", () => {
    expect(Object.keys(PENDING_V2_ROUTES).filter((r) => !apiV2.routes.includes(r))).toEqual([]);
    expect(apiExamples.filter((e) => !contractByKey.has(e.route) && !PENDING_V2_ROUTES[e.route]).map((e) => e.file)).toEqual([]);
  });

  // The components of routes still to build already fit their examples
  const componentCases: [string, z.ZodType, (data: any) => unknown[]][] = [
    ["enrich-verlassen.json", lexemeSchema, (d) => d.lexemes],
    ["search-bank.json", lexemeSchema, (d) => d.lexemes],
    ["override-manual.json", lexemeSchema, (d) => [d]],
    ["override-ai.json", lexemeSchema, (d) => [d]],
    ["collection-items.json", collectionItemSchema, (d) => d.items],
    ["collection-add-items.json", collectionItemSchema, (d) => d.items],
    ["sentences.json", sentenceSchema, (d) => d.sentences],
    ["ai-quota.json", aiQuotaSchema, (d) => [d]],
    ["ai-job-done.json", aiJobSchema, (d) => [d]],
    ["ai-job-running.json", aiJobSchema, (d) => [d]],
    ["ai-job-expand-done.json", aiJobSchema, (d) => [d]],
    ["ai-expand-accepted.json", aiJobAcceptedSchema, (d) => [d]],
  ];
  for (const [file, schema, values] of componentCases) {
    test(`${file}: its data fits the component`, () => {
      const example = apiExamples.find((e) => e.file === file)!;
      const items = values((example.body as any).data);
      expect(items.length).toBeGreaterThan(0);
      expect(items.flatMap((item) => issuesOf(file, schema.safeParse(item)))).toEqual([]);
    });
  }
});

describe("AC-CONTRATO-10: v2 responses have exactly the keys of their example", () => {
  const detail = apiExamples.find((e) => e.file === "collection-detail.json")!;
  const sentences = apiExamples.find((e) => e.file === "sentences.json")!;

  test("the example itself matches", () => {
    expect(exampleKeyDifferences(detail.route, 200, detail.body)).toEqual([]);
  });

  test("an extra key at any level fails", () => {
    const body = structuredClone(detail.body) as any;
    body.data.items[1].sense.extra = 1;
    expect(() => assertMatchesExampleKeys("GET", "/collections/some-id", 200, body)).toThrow(
      /keys differ from the example: .*\(root\)\.data\.items\[1\]\.sense\.extra: extra/,
    );
  });

  test("a missing key at any level fails", () => {
    const body = structuredClone(detail.body) as any;
    delete body.data.items[0].lexeme.overridden;
    delete body.data.collection.authorName;
    expect(() => assertMatchesExampleKeys("GET", "/collections/some-id", 200, body)).toThrow(ContractMismatchError);
    expect(exampleKeyDifferences(detail.route, 200, body)).toEqual([
      "collection-detail.json: (root).data.collection.authorName: missing (the example has it)",
      "collection-detail.json: (root).data.items[0].lexeme.overridden: missing (the example has it)",
    ]);
  });

  test("values may differ: null for an object, other array lengths, map keys of contractions", () => {
    const body = structuredClone(detail.body) as any;
    body.data.collection.description = null;
    body.data.items[0].lexeme.noun = null;
    body.data.items.push(structuredClone(body.data.items[1]));
    expect(keyDifferences(body, detail.body)).toEqual([]);
    expect(
      keyDifferences({ preposition: { contractions: { dem: "zum" } } }, { preposition: { contractions: {} } }),
    ).toEqual([]);
  });

  test("array elements match one example element (slots of each kind)", () => {
    const body = structuredClone(sentences.body) as any;
    const slots = body.data.sentences[0].slots;
    slots.reverse();
    expect(keyDifferences(body, sentences.body)).toEqual([]);
    slots[0].text2 = null;
    expect(keyDifferences(body, sentences.body).length).toBeGreaterThan(0);
  });

  test("several examples of one route and status: any of them matches", () => {
    for (const file of ["ai-job-done.json", "ai-job-running.json"]) {
      const example = apiExamples.find((e) => e.file === file)!;
      expect(exampleKeyDifferences(example.route, 200, example.body)).toEqual([]);
    }
  });

  test("validator bodies on an error status are not compared with an AppError example", () => {
    const invalid = { success: false, error: { name: "ZodError", message: "[]" } };
    expect(exampleKeyDifferences("POST /collections/:id/items", 400, invalid)).toBeUndefined();
    expect(exampleKeyDifferences("POST /collections/:id/items", 400, { message: "x", code: "UNKNOWN_SENSE", extra: 1 }))
      .toEqual(["error-unknown-sense.json: (root).extra: extra (not in the example)"]);
  });

  describe("a real response goes through the check in apiRequest()", () => {
    let headers: Record<string, string>;
    let collectionId: string;

    beforeAll(async () => {
      await useFreshDatabase();
      const owner = await createUser("Anna");
      ({ headers } = await createUserWithApiKey());
      const { senseIds } = await seedLexemes();
      const keys = ["Arzt", "verlassen.confiar", "fahren.conducir", "für"].map((k) => senseIds.get(k)!);
      collectionId = (await createCollection(owner.user.id, "Ejemplo", keys)).id;
    });

    test("GET /collections/:id has the keys of collection-detail.json", async () => {
      const res = await apiRequest(`/collections/${collectionId}`, { headers });
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.data.items).toHaveLength(4);
      expect(exampleKeyDifferences(detail.route, 200, body)).toEqual([]);
    });
  });
});
