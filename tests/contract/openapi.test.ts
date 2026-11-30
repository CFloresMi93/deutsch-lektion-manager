// AC-CONTRATO-06: contract/openapi.json is a structurally valid OpenAPI 3.1
// document whose every $ref resolves; AC-CONTRATO-05 for the routes declared.
import { describe, expect, test } from "bun:test";
import { version } from "../../package.json";
import { contractRoutes } from "../../src/contract/routes";
import { API_KEY_SCHEME, CONTRACT_TITLE, toOpenApiPath } from "../../src/contract/openapi";

const ROOT = new URL("../..", import.meta.url).pathname;
const doc: any = await Bun.file(`${ROOT}contract/openapi.json`).json();

const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];

function operations() {
  const ops: { method: string; path: string; op: any }[] = [];
  for (const [path, item] of Object.entries<any>(doc.paths)) {
    for (const method of Object.keys(item)) {
      if (METHODS.includes(method)) ops.push({ method, path, op: item[method] });
    }
  }
  return ops;
}

/** Resolves a local JSON pointer (`#/components/schemas/X`) against the document. */
function resolvePointer(ref: string) {
  if (!ref.startsWith("#")) return undefined;
  let node: any = doc;
  for (const raw of ref.slice(1).split("/").filter(Boolean)) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (node === null || typeof node !== "object" || !(key in node)) return undefined;
    node = node[key];
  }
  return node;
}

function collectRefs(node: unknown, found: string[] = []) {
  if (Array.isArray(node)) node.forEach((n) => collectRefs(n, found));
  else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string") found.push(value);
      else collectRefs(value, found);
    }
  }
  return found;
}

describe("AC-CONTRATO-06: OpenAPI 3.1 structure", () => {
  test("top level: openapi 3.1.x, info, paths, components", () => {
    expect(doc.openapi).toMatch(/^3\.1\.\d+$/);
    expect(doc.info).toEqual({ title: CONTRACT_TITLE, version });
    expect(CONTRACT_TITLE).toBe("Deutsch Lektion Manager API");
    expect(typeof doc.paths).toBe("object");
    expect(typeof doc.components).toBe("object");
    expect(doc.components.securitySchemes[API_KEY_SCHEME]).toEqual({
      type: "apiKey",
      in: "header",
      name: "x-api-key",
    });
  });

  test("every path starts with / and every operation is well formed", () => {
    const ops = operations();
    expect(ops.length).toBeGreaterThan(0);
    const operationIds = new Set<string>();

    for (const { path, op } of ops) {
      expect(path.startsWith("/")).toBe(true);
      expect(typeof op.operationId).toBe("string");
      expect(operationIds.has(op.operationId)).toBe(false);
      operationIds.add(op.operationId);

      const statuses = Object.keys(op.responses);
      expect(statuses.length).toBeGreaterThan(0);
      for (const status of statuses) {
        expect(status).toMatch(/^[1-5]\d\d$/);
        const response = op.responses[status];
        expect(typeof response.description).toBe("string");
        expect(typeof response.content["application/json"].schema).toBe("object");
      }

      for (const param of op.parameters ?? []) {
        expect(["query", "path", "header", "cookie"]).toContain(param.in);
        expect(typeof param.name).toBe("string");
        expect(typeof param.schema).toBe("object");
        if (param.in === "path") expect(param.required).toBe(true);
      }

      // Every {param} in the path is declared as a path parameter.
      const templated = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
      const declared = (op.parameters ?? []).filter((p: any) => p.in === "path").map((p: any) => p.name);
      expect(declared.sort()).toEqual(templated.sort());

      for (const requirement of op.security ?? []) {
        for (const scheme of Object.keys(requirement)) {
          expect(doc.components.securitySchemes[scheme]).toBeDefined();
        }
      }

      if (op.requestBody) {
        expect(typeof op.requestBody.content["application/json"].schema).toBe("object");
      }
    }
  });

  test("every $ref resolves inside the document", () => {
    for (const ref of collectRefs(doc)) {
      expect({ ref, resolved: resolvePointer(ref) !== undefined }).toEqual({ ref, resolved: true });
    }
  });

  test("no JSON Schema $schema keys leak into the operations", () => {
    expect(JSON.stringify(doc.paths)).not.toContain('"$schema"');
  });
});

describe("AC-CONTRATO-05: x-api-key only on authGuard routes", () => {
  test("routes in the registry declare security exactly when they are protected", () => {
    for (const route of contractRoutes) {
      const op = doc.paths[toOpenApiPath(route.path)][route.method.toLowerCase()];
      if (route.auth) expect(op.security).toEqual([{ [API_KEY_SCHEME]: [] }]);
      else expect(op.security).toBeUndefined();
    }
  });

  test("login, register and pow challenge are public; /users/me is protected", () => {
    expect(doc.paths["/users/login"].post.security).toBeUndefined();
    expect(doc.paths["/users/register"].post.security).toBeUndefined();
    expect(doc.paths["/users/pow/challenge"].post.security).toBeUndefined();
    expect(doc.paths["/users/me"].patch.security).toEqual([{ [API_KEY_SCHEME]: [] }]);
  });
});
