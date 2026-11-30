import { beforeAll, describe, expect, test } from "bun:test";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUser, createUserWithApiKey } from "../support/auth";
import { createCollection } from "../support/seed";

let email: string;
let password: string;
let userId: string;

const login = (body: unknown) =>
  apiRequest("/users/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  await useFreshDatabase();
  const seeded = await createUser("Carla", "carla@test.local");
  ({ email, password } = seeded);
  userId = seeded.user.id;
  await createCollection(userId, "Reisen");
});

describe("AC-PRUEBAS-06: login and authGuard", () => {
  test("login returns an API key that authGuard accepts on GET /collections", async () => {
    const res = await login({ email, password });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.message).toBe("Login successful");
    expect(body.data.user.email).toBe(email);
    expect(body.data.user.password).toBeUndefined();
    expect(typeof body.data.apiKey.key).toBe("string");

    const cols = await apiRequest("/collections", { headers: { "x-api-key": body.data.apiKey.key } });
    expect(cols.status).toBe(200);
    const colsBody = (await cols.json()) as any;
    expect(colsBody.data.map((c: any) => c.name)).toEqual(["Reisen"]);
  });

  test("a new login invalidates the previous key", async () => {
    const first = ((await (await login({ email, password })).json()) as any).data.apiKey.key;
    const second = ((await (await login({ email, password })).json()) as any).data.apiKey.key;
    expect((await apiRequest("/collections", { headers: { "x-api-key": first } })).status).toBe(401);
    expect((await apiRequest("/collections", { headers: { "x-api-key": second } })).status).toBe(200);
  });

  test("GET /collections without x-api-key is a 401", async () => {
    const res = await apiRequest("/collections");
    expect(res.status).toBe(401);
  });

  test("wrong password is a 401 INVALID_CREDENTIALS", async () => {
    const res = await login({ email, password: "wrong-password" });
    expect(res.status).toBe(401);
    const body = (await res.json()) as any;
    expect(body.code).toBe("INVALID_CREDENTIALS");
  });

  test("invalid login body is a 400", async () => {
    const res = await login({ email: "not-an-email", password: "" });
    expect(res.status).toBe(400);
  });

  test("createUserWithApiKey headers pass authGuard", async () => {
    const { headers } = await createUserWithApiKey();
    expect((await apiRequest("/collections", { headers })).status).toBe(200);
  });
});
