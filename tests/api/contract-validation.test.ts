import { beforeAll, describe, expect, test } from "bun:test";
import {
  apiRequest,
  assertMatchesContract,
  ContractMismatchError,
  findContractRoute,
} from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";

let headers: Record<string, string>;

beforeAll(async () => {
  await useFreshDatabase();
  ({ headers } = await createUserWithApiKey());
});

describe("AC-CONTRATO-04: API responses are validated against the contract", () => {
  test("a body that matches its route and status passes", () => {
    expect(() => assertMatchesContract("GET", "/health", 200, { status: "ok" })).not.toThrow();
  });

  test("a body with an extra field fails", () => {
    expect(() => assertMatchesContract("GET", "/health", 200, { status: "ok", extra: 1 })).toThrow(ContractMismatchError);
  });

  test("a body with a wrong type fails", () => {
    expect(() =>
      assertMatchesContract("GET", "/collections", 200, { message: "ok", data: [{ id: 1 }] }),
    ).toThrow(/GET \/collections -> 200: body does not match/);
  });

  test("a status the route does not declare fails", () => {
    expect(() => assertMatchesContract("GET", "/health", 418, { status: "ok" })).toThrow(/status not declared/);
  });

  test("a route missing from the contract fails", async () => {
    await expect(apiRequest("/not-a-route")).rejects.toThrow(/No contract route for GET \/not-a-route/);
  });

  test("static routes win over /:id routes, and the query string is ignored", () => {
    expect(findContractRoute("GET", "/collections/community").path).toBe("/collections/community");
    expect(findContractRoute("DELETE", "/collections/abc").path).toBe("/collections/:id");
    expect(findContractRoute("GET", "/collections/community?q=bahn").path).toBe("/collections/community");
  });

  test("apiRequest validates real responses and keeps the body readable", async () => {
    const res = await apiRequest("/collections", { headers });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(Array.isArray(body.data)).toBe(true);
    const unauthorized = await apiRequest("/collections");
    expect(unauthorized.status).toBe(401);
  });
});
