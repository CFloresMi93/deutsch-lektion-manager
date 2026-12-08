// AC-DICC-10: the nine v1 routes retired by specs/api-v2.md answer 404
// "Route not found" and are gone from the contract.
import { beforeAll, describe, expect, test } from "bun:test";
import { app } from "../../src/app";
import { contractRoutes } from "../../src/contract/routes";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";

const ROOT = new URL("../..", import.meta.url).pathname;
const SOME_ID = "0190c6d2-0000-7000-8000-000000000001";

// [method, concrete path, contract path]
const RETIRED: [string, string, string][] = [
  ["POST", `/collections/${SOME_ID}/words`, "/collections/:id/words"],
  ["DELETE", "/collections/erase-word", "/collections/erase-word"],
  ["GET", "/collections/search?name=a", "/collections/search"],
  ["GET", `/words/by-collections?ids=${SOME_ID}`, "/words/by-collections"],
  ["GET", `/words/by-ids?ids=${SOME_ID}`, "/words/by-ids"],
  ["GET", "/words/exact?word=Haus", "/words/exact"],
  ["POST", "/words", "/words"],
  ["POST", "/words/raw", "/words/raw"],
  ["POST", "/ai/enrich-word", "/ai/enrich-word"],
];

const openApiPath = (path: string) => path.replace(/:(\w+)/g, "{$1}");

let headers: Record<string, string>;

beforeAll(async () => {
  await useFreshDatabase();
  ({ headers } = await createUserWithApiKey("Retired"));
});

describe("AC-DICC-10: retired v1 routes", () => {
  test("there are exactly nine", () => {
    expect(new Set(RETIRED.map(([m, , p]) => `${m} ${p}`)).size).toBe(9);
  });

  for (const [method, path, contractPath] of RETIRED) {
    test(`${method} ${contractPath} answers 404 Route not found`, async () => {
      const hasBody = method === "POST" || method === "DELETE";
      // app.request, not apiRequest: the route is meant to be missing from the contract
      const res = await app.request(path, {
        method,
        headers: hasBody ? { ...headers, "content-type": "application/json" } : headers,
        body: hasBody ? JSON.stringify({ word: "warten" }) : undefined,
      });
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ message: "Route not found" });
    });

    test(`${method} ${contractPath} is not in the contract or the app`, async () => {
      expect(contractRoutes.some((r) => r.method === method && r.path === contractPath)).toBe(false);
      expect(app.routes.some((r) => r.method === method && r.path === contractPath)).toBe(false);
      const doc: any = await Bun.file(`${ROOT}contract/openapi.json`).json();
      expect(doc.paths[openApiPath(contractPath)]?.[method.toLowerCase()]).toBeUndefined();
    });
  }
});
