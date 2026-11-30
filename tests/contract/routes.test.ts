// AC-CONTRATO-03: the contract declares exactly the method + path pairs that the
// Hono app registers (app.routes), including /health and /status.
import { describe, expect, test } from "bun:test";
import { app } from "../../src/app";
import { contractRoutes } from "../../src/contract/routes";
import { toOpenApiPath } from "../../src/contract/openapi";

const ROOT = new URL("../..", import.meta.url).pathname;
const doc: any = await Bun.file(`${ROOT}contract/openapi.json`).json();

const key = (method: string, path: string) => `${method.toUpperCase()} ${path}`;

/** Concrete routes of the app (middleware `ALL` entries left out). */
const appRoutes = [
  ...new Set(app.routes.filter((r) => r.method !== "ALL").map((r) => key(r.method, r.path))),
].sort();

describe("AC-CONTRATO-03: contract routes equal app.routes", () => {
  test("the registry in src/contract has exactly the app routes, once each", () => {
    const declared = contractRoutes.map((r) => key(r.method, r.path));
    expect(new Set(declared).size).toBe(declared.length);
    expect([...declared].sort()).toEqual(appRoutes);
    expect(appRoutes).toContain("GET /health");
    expect(appRoutes).toContain("GET /status");
  });

  test("contract/openapi.json has exactly the app routes", () => {
    const inFile: string[] = [];
    for (const [path, item] of Object.entries<any>(doc.paths)) {
      for (const method of Object.keys(item)) inFile.push(key(method, path));
    }
    expect(inFile.sort()).toEqual(appRoutes.map((r) => {
      const [method, path] = r.split(" ");
      return key(method!, toOpenApiPath(path!));
    }).sort());
  });

  test("a route missing from the registry is detected", () => {
    const declared = new Set(contractRoutes.slice(1).map((r) => key(r.method, r.path)));
    expect(appRoutes.filter((r) => !declared.has(r))).toEqual([
      key(contractRoutes[0]!.method, contractRoutes[0]!.path),
    ]);
  });
});
