import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { app } from "../../src/app";
import { powService } from "../../src/services/pow.service";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { seedWords } from "../support/seed";
import { PENDING_ROUTES, ROUTE_CASES, type RouteContext } from "../support/route-cases";

const originalDifficulty = powService.difficulty;
let ctx: RouteContext;

const key = (method: string, path: string) => `${method} ${path}`;

/** Every concrete route of the app (middleware `ALL` entries left out), once each. */
function appRoutes() {
  return [...new Set(app.routes.filter((r) => r.method !== "ALL").map((r) => key(r.method, r.path)))].sort();
}

beforeAll(async () => {
  await useFreshDatabase();
  powService.difficulty = 2;
  const ids = await seedWords();
  const { headers, user } = await createUserWithApiKey("Routes");
  ctx = { headers, userId: user.id, ids };
});

afterAll(() => {
  powService.difficulty = originalDifficulty;
});

describe("AC-PRUEBAS-09: every route of src/app.ts has a 2xx and a 400 case", () => {
  test("app.routes and the case table match (pending list only for T007 routes)", () => {
    const routes = appRoutes();
    const cased = ROUTE_CASES.map((c) => key(c.method, c.path));
    expect(new Set(cased).size).toBe(cased.length);
    expect([...cased, ...PENDING_ROUTES].sort()).toEqual(routes);
  });

  test("only routes that read no input skip the 400 case", () => {
    const skipped = ROUTE_CASES.filter((c) => c.badRequest === null);
    for (const c of skipped) expect(c.noInputReason).toBeTruthy();
    expect(skipped.map((c) => key(c.method, c.path))).toEqual(["GET /health", "POST /users/pow/challenge"]);
  });

  for (const c of ROUTE_CASES) {
    test(`${c.method} ${c.path} -> ${c.ok.status} with valid input`, async () => {
      const res = await c.ok.send(ctx);
      const body = (await res.json()) as any;
      expect({ status: res.status, body }).toMatchObject({ status: c.ok.status });
      if (c.path !== "/health") {
        expect(typeof body.message).toBe("string");
        expect(body.data).toBeDefined();
      }
      c.ok.check?.(body);
    });

    if (c.badRequest) {
      const bad = c.badRequest;
      test(`${c.method} ${c.path} -> 400 with invalid input`, async () => {
        const res = await bad(ctx);
        expect(res.status).toBe(400);
      });
    }
  }
});
