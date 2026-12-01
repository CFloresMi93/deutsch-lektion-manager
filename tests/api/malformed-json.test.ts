// F048 [N005]: an empty or malformed JSON body on a route with a json
// validator answers 400 with the validator's body (validationErrorBody),
// never the 500 of app.onError.
import { beforeAll, describe, expect, test } from "bun:test";
import { apiRequest } from "../support/contract-request";
import { contractRoutes } from "../../src/contract/routes";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";

let headers: Record<string, string>;

beforeAll(async () => {
  await useFreshDatabase();
  ({ headers } = await createUserWithApiKey());
});

const jsonRoutes = contractRoutes.filter((r) => r.request?.json);
const someId = "00000000-0000-4000-8000-000000000000";

const bodies: Array<[string, string]> = [
  ["empty body", ""],
  ["malformed JSON", "{mal"],
];

describe("F048: empty or malformed JSON body answers 400", () => {
  test("every route with a json validator is covered", () => {
    expect(jsonRoutes.length).toBeGreaterThanOrEqual(11);
  });

  for (const route of jsonRoutes) {
    for (const [label, body] of bodies) {
      test(`${route.method} ${route.path} with ${label} -> 400`, async () => {
        const path = route.path.replace(/:[^/]+/g, someId);
        const res = await apiRequest(path, {
          method: route.method,
          headers: { ...headers, "content-type": "application/json" },
          body,
        });
        expect(res.status).toBe(400);
        const json = (await res.json()) as any;
        expect(json.success).toBe(false);
        expect(json.error.name).toBe("ZodError");
        expect(JSON.parse(json.error.message)[0].message).toBe("Malformed JSON in request body");
      });
    }
  }

  test("a well-formed but invalid body is still the usual validation 400", async () => {
    const res = await apiRequest("/users/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: 1 }),
    });
    expect(res.status).toBe(400);
    const json = (await res.json()) as any;
    expect(json.success).toBe(false);
    expect(json.error.message).not.toContain("Malformed JSON");
  });
});
