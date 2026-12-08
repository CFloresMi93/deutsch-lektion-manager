// OpenAPI 3.1 generator for the contract (specs/contrato.md). Pure functions:
// no file access, no app import, so tests can build and compare in memory.
import { z } from "zod";
import { version } from "../../package.json";
import type { ContractRoute } from "./routes";
import { contractSchemas, namedSchemas } from "./schemas";

export const CONTRACT_TITLE = "Deutsch Lektion Manager API";
export const API_KEY_SCHEME = "ApiKeyAuth";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const COMPONENT_PREFIX = "#/components/schemas/";

/** Points every local `#/$defs/X` reference to `#/components/schemas/X`. */
function rewriteRefs(node: Json): Json {
  if (Array.isArray(node)) return node.map(rewriteRefs);
  if (node && typeof node === "object") {
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) =>
        key === "$ref" && typeof value === "string" && value.startsWith("#/$defs/")
          ? [key, COMPONENT_PREFIX + value.slice("#/$defs/".length)]
          : [key, rewriteRefs(value)],
      ),
    );
  }
  return node;
}

/**
 * JSON Schema of a Zod schema. Output schemas registered in `contractSchemas`
 * go to `components` (shared across routes) and are referenced with `$ref`.
 */
function jsonSchema(
  schema: z.ZodType,
  io: "input" | "output",
  components?: { [name: string]: Json },
): JsonObject {
  const out = z.toJSONSchema(schema, {
    io,
    unrepresentable: "any",
    ...(components ? { metadata: contractSchemas } : {}),
  }) as JsonObject;
  delete out.$schema;

  const defs = out.$defs as JsonObject | undefined;
  delete out.$defs;
  if (!components || !defs) return out;

  for (const [name, def] of Object.entries(defs)) {
    const value = rewriteRefs(def);
    if (name in components && serializeContract(components[name]) !== serializeContract(value)) {
      throw new Error(`Contract schema ${name} differs between routes`);
    }
    components[name] = value;
  }
  return rewriteRefs(out) as JsonObject;
}

/** `/collections/:id` -> `/collections/{id}` */
export function toOpenApiPath(path: string) {
  return path.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

/** `PATCH /users/me` -> `patchUsersMe`; params become `ById`. */
function operationId(route: ContractRoute) {
  const parts = route.path
    .split("/")
    .filter(Boolean)
    .flatMap((segment) =>
      segment.startsWith(":") ? ["by", segment.slice(1)] : segment.split(/[-_]/),
    );
  return (
    route.method.toLowerCase() +
    parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("")
  );
}

function parameters(shape: z.ZodObject, location: "query" | "path"): Json[] {
  const objectSchema = jsonSchema(shape, "input");
  const required = new Set((objectSchema.required as string[] | undefined) ?? []);
  const properties = (objectSchema.properties as JsonObject | undefined) ?? {};

  return Object.entries(properties).map(([name, schema]) => ({
    name,
    in: location,
    required: location === "path" || required.has(name),
    schema,
  }));
}

function operation(route: ContractRoute, components: { [name: string]: Json }): JsonObject {
  const op: JsonObject = {
    operationId: operationId(route),
    summary: route.summary,
    tags: [route.tag],
  };

  const params: Json[] = [];
  if (route.request?.params) params.push(...parameters(route.request.params, "path"));
  if (route.request?.query) params.push(...parameters(route.request.query, "query"));
  if (params.length > 0) op.parameters = params;

  if (route.request?.json) {
    op.requestBody = {
      required: true,
      content: { "application/json": { schema: jsonSchema(route.request.json, "input") } },
    };
  }

  if (route.auth) op.security = [{ [API_KEY_SCHEME]: [] }];

  const responses: JsonObject = {};
  for (const [status, response] of Object.entries(route.responses)) {
    responses[status] = {
      description: response.description,
      content: { "application/json": { schema: jsonSchema(response.schema, "output", components) } },
    };
  }
  op.responses = responses;

  return op;
}

/** The whole OpenAPI 3.1 document for the given routes. */
export function buildOpenApi(routes: ContractRoute[], apiVersion: string = version): JsonObject {
  const paths: { [path: string]: JsonObject } = {};
  const schemas: { [name: string]: Json } = {};

  for (const route of routes) {
    const path = toOpenApiPath(route.path);
    const item = (paths[path] ??= {});
    const method = route.method.toLowerCase();
    if (item[method]) throw new Error(`Duplicate contract route: ${route.method} ${route.path}`);
    item[method] = operation(route, schemas);
  }

  // Named shapes no route uses yet (v2 routes still to build) are published too,
  // so the app can read every type of specs/api-v2.md from the contract
  // (nested in a wrapper: a named schema at the root is inlined, not moved to $defs).
  for (const schema of Object.values(namedSchemas)) jsonSchema(z.object({ schema }), "output", schemas);

  return {
    openapi: "3.1.0",
    info: { title: CONTRACT_TITLE, version: apiVersion },
    paths,
    components: {
      schemas,
      securitySchemes: {
        [API_KEY_SCHEME]: { type: "apiKey", in: "header", name: "x-api-key" },
      },
    },
  };
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

/** Stable text form: keys sorted, 2-space indent, trailing newline. */
export function serializeContract(doc: unknown) {
  return JSON.stringify(sortKeys(doc), null, 2) + "\n";
}

const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];

const SCHEMA_REF = "#/components/schemas/";

/** Names of the component schemas referenced with `$ref` anywhere inside `node`. */
function referencedSchemas(node: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const item of node) referencedSchemas(item, found);
  } else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string" && value.startsWith(SCHEMA_REF)) {
        found.add(value.slice(SCHEMA_REF.length));
      } else {
        referencedSchemas(value, found);
      }
    }
  }
  return found;
}

/**
 * Component schemas that differ between both documents, plus every schema that
 * references one of them (directly or through other schemas), in either document.
 */
function affectedSchemas(expected: any, actual: any, same: (a: unknown, b: unknown) => boolean) {
  const e = expected?.components?.schemas ?? {};
  const a = actual?.components?.schemas ?? {};
  const names = [...new Set([...Object.keys(e), ...Object.keys(a)])].sort();
  const changed = names.filter((name) => !same(e[name], a[name]));

  const affected = new Set(changed);
  let grew = true;
  while (grew) {
    grew = false;
    for (const name of names) {
      if (affected.has(name)) continue;
      const refs = [...referencedSchemas(e[name]), ...referencedSchemas(a[name])];
      if (refs.some((ref) => affected.has(ref))) {
        affected.add(name);
        grew = true;
      }
    }
  }
  return { changed, affected };
}

/**
 * Compares two contract documents and lists what differs: `METHOD /path` for
 * each operation added, removed or changed, each component schema that changed
 * with the operations that use it (directly or through other schemas), and the
 * other top-level sections (`info`...) that changed.
 */
export function diffContracts(expected: any, actual: any): string[] {
  const differences: string[] = [];
  const same = (a: unknown, b: unknown) => serializeContract(a ?? null) === serializeContract(b ?? null);

  const expectedPaths = expected?.paths ?? {};
  const actualPaths = actual?.paths ?? {};
  const allPaths = [...new Set([...Object.keys(expectedPaths), ...Object.keys(actualPaths)])].sort();

  for (const path of allPaths) {
    const e = expectedPaths[path] ?? {};
    const a = actualPaths[path] ?? {};
    const keys = [...new Set([...Object.keys(e), ...Object.keys(a)])].sort();
    for (const key of keys) {
      if (same(e[key], a[key])) continue;
      const label = METHODS.includes(key) ? `${key.toUpperCase()} ${path}` : `${path} (${key})`;
      if (!(key in a)) differences.push(`${label}: missing in contract/openapi.json`);
      else if (!(key in e)) differences.push(`${label}: not in src/contract`);
      else differences.push(`${label}: differs`);
    }
  }

  const { changed, affected } = affectedSchemas(expected, actual, same);
  if (changed.length > 0) {
    const listed = new Set(differences.map((line) => line.slice(0, line.indexOf(":"))));
    for (const name of changed) differences.push(`components.schemas.${name}: differs`);
    for (const path of allPaths) {
      const e = expectedPaths[path] ?? {};
      const a = actualPaths[path] ?? {};
      for (const key of [...new Set([...Object.keys(e), ...Object.keys(a)])].sort()) {
        if (!METHODS.includes(key)) continue;
        const label = `${key.toUpperCase()} ${path}`;
        if (listed.has(label)) continue;
        const used = [...new Set([...referencedSchemas(e[key]), ...referencedSchemas(a[key])])]
          .filter((name) => affected.has(name))
          .sort();
        if (used.length > 0) differences.push(`${label}: uses changed schema ${used.join(", ")}`);
      }
    }
  }

  const sections = [...new Set([...Object.keys(expected ?? {}), ...Object.keys(actual ?? {})])]
    .filter((key) => key !== "paths")
    .sort();
  for (const key of sections) {
    if (key === "components") {
      const { schemas: _expectedSchemas, ...eRest } = expected?.components ?? {};
      const { schemas: _actualSchemas, ...aRest } = actual?.components ?? {};
      if (!same(eRest, aRest)) differences.push("components: differs");
      continue;
    }
    if (!same(expected?.[key], actual?.[key])) differences.push(`${key}: differs`);
  }

  return differences;
}
