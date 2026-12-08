// Shared response examples of specs/ejemplos-api/ (identical in the backend and
// the Unity app repos). Used by the example test (AC-CONTRATO-09) and by
// apiRequest(), which compares the keys of every v2 response with the example
// of its route (AC-CONTRATO-10).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const EXAMPLES_DIR = join(new URL("../..", import.meta.url).pathname, "specs/ejemplos-api");

export interface ApiExample {
  file: string;
  /** `METHOD /path` with `:param` segments, as in the contract. */
  route: string;
  status: number;
  body: unknown;
}

export const apiExamples: ApiExample[] = readdirSync(EXAMPLES_DIR)
  .filter((file) => file.endsWith(".json"))
  .sort()
  .map((file) => {
    const { route, status, body } = JSON.parse(readFileSync(join(EXAMPLES_DIR, file), "utf8"));
    return { file, route, status, body };
  });

/**
 * v2 routes of specs/api-v2.md not built yet, with the task that builds them.
 * Their examples are skipped until then; the example test fails once a route
 * here is in the contract, so the entry must be removed in that task.
 */
export const PENDING_V2_ROUTES: Record<string, string> = {
  "GET /collections/items": "T031",
  "POST /collections/:id/items": "T031",
  "DELETE /collections/:id/items/:senseId": "T031",
  "GET /words/search": "T032",
  "GET /lexemes/:id": "T032",
  "POST /words/enrich": "T034",
  "GET /ai/quota": "T036",
  "PUT /lexemes/:id/override": "T041",
  "DELETE /lexemes/:id/override": "T041",
  "POST /lexemes/:id/override/ai": "T042",
  "POST /ai/collections": "T043",
  "GET /ai/jobs/:id": "T043",
  "GET /sentences": "T048",
  "POST /ai/review": "T049",
  "POST /ai/chat": "T051",
};

/** Fields whose keys are data (a map), not part of the shape: `contractions`. */
const MAP_FIELDS = new Set(["contractions"]);

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Key differences between `actual` and the `expected` example, at every level.
 * Values may differ: a `null` or a scalar on either side is not compared, and
 * each array element only has to match the keys of one example element (slots
 * of different kinds). The contract schema checks the types.
 */
export function keyDifferences(actual: unknown, expected: unknown, path = "(root)"): string[] {
  if (Array.isArray(actual) && Array.isArray(expected)) {
    if (expected.length === 0) return [];
    const differences: string[] = [];
    actual.forEach((element, i) => {
      const perExample = expected.map((e) => keyDifferences(element, e, `${path}[${i}]`));
      if (!perExample.some((d) => d.length === 0)) differences.push(...perExample[0]!);
    });
    return differences;
  }
  if (!isObject(actual) || !isObject(expected)) return [];
  if (MAP_FIELDS.has(path.slice(path.lastIndexOf(".") + 1))) return [];

  const differences: string[] = [];
  for (const key of Object.keys(expected)) {
    if (!(key in actual)) differences.push(`${path}.${key}: missing (the example has it)`);
  }
  for (const key of Object.keys(actual)) {
    if (!(key in expected)) differences.push(`${path}.${key}: extra (not in the example)`);
    else differences.push(...keyDifferences(actual[key], expected[key], `${path}.${key}`));
  }
  return differences;
}

/**
 * Key differences between a response of a contract route and its examples
 * (empty when it matches one of them). `undefined` when no example applies:
 * the route and status have none, or the body is not an AppError one
 * (`{ message, code }`) on an error status (validator and authGuard bodies).
 */
export function exampleKeyDifferences(route: string, status: number, body: unknown): string[] | undefined {
  const examples = apiExamples.filter((e) => e.route === route && e.status === status);
  if (examples.length === 0) return undefined;
  if (status >= 400 && !(isObject(body) && "code" in body)) return undefined;

  const perExample = examples.map((e) => keyDifferences(body, e.body).map((d) => `${e.file}: ${d}`));
  return perExample.some((d) => d.length === 0) ? [] : perExample.flat();
}
