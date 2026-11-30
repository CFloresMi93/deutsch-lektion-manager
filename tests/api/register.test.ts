import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { apiRequest } from "../support/contract-request";
import { db } from "../../src/lib/client";
import { apikeys, users } from "../../src/db/_index";
import { DIFFICULTY, powService } from "../../src/services/pow.service";
import { useFreshDatabase } from "../support/pglite-client";

// Low difficulty injected only here; production keeps DIFFICULTY = 5.
const TEST_DIFFICULTY = 2;
const originalDifficulty = powService.difficulty;
const originalTtl = powService.ttlMs;

const post = (path: string, body?: unknown) =>
  apiRequest(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const hashOf = (nonce: string, n: number) =>
  createHash("sha256").update(nonce + n).digest("hex");

function solve(nonce: string, difficulty: number) {
  const prefix = "0".repeat(difficulty);
  for (let n = 0; ; n++) if (hashOf(nonce, n).startsWith(prefix)) return n;
}

function wrongSolution(nonce: string, difficulty: number) {
  const prefix = "0".repeat(difficulty);
  for (let n = 0; ; n++) if (!hashOf(nonce, n).startsWith(prefix)) return n;
}

async function getChallenge() {
  const res = await post("/users/pow/challenge");
  expect(res.status).toBe(200);
  const body = (await res.json()) as any;
  return body.data as { nonce: string; difficulty: number };
}

const newUser = (email: string) => ({ name: "Lena", email, password: "secret-password" });

async function usersWithEmail(email: string) {
  return db.select().from(users).where(eq(users.email, email));
}

beforeAll(async () => {
  await useFreshDatabase();
  powService.difficulty = TEST_DIFFICULTY;
});

afterAll(() => {
  powService.difficulty = originalDifficulty;
  powService.ttlMs = originalTtl;
});

describe("AC-PRUEBAS-07: register with proof of work", () => {
  test("the real difficulty stays at 5", () => {
    expect(DIFFICULTY).toBe(5);
    expect(originalDifficulty).toBe(5);
  });

  test("challenge returns a nonce and the injected difficulty", async () => {
    const { nonce, difficulty } = await getChallenge();
    expect(nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(difficulty).toBe(TEST_DIFFICULTY);
  });

  test("a valid solution creates the user and returns an API key", async () => {
    const email = "lena@test.local";
    const { nonce, difficulty } = await getChallenge();
    const res = await post("/users/register", { ...newUser(email), nonce, n: solve(nonce, difficulty) });

    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.data.user.email).toBe(email);
    expect(body.data.user.password).toBeUndefined();
    expect(typeof body.data.apiKey.key).toBe("string");

    const rows = await usersWithEmail(email);
    expect(rows).toHaveLength(1);
    const keys = await db.select().from(apikeys).where(eq(apikeys.userId, rows[0]!.id));
    expect(keys).toHaveLength(1);

    // The issued key works on a private route.
    const me = await apiRequest("/collections", { headers: { "x-api-key": body.data.apiKey.key } });
    expect(me.status).toBe(200);
  });

  test("an invalid solution answers 401 and creates no user", async () => {
    const email = "invalid@test.local";
    const { nonce, difficulty } = await getChallenge();
    const res = await post("/users/register", { ...newUser(email), nonce, n: wrongSolution(nonce, difficulty) });

    expect(res.status).toBe(401);
    expect(((await res.json()) as any).code).toBe("POW_INVALID");
    expect(await usersWithEmail(email)).toHaveLength(0);
  });

  test("an unknown nonce answers 401 and creates no user", async () => {
    const email = "unknown@test.local";
    const res = await post("/users/register", { ...newUser(email), nonce: "deadbeef", n: 0 });

    expect(res.status).toBe(401);
    expect(((await res.json()) as any).code).toBe("POW_CHALLENGE_INVALID");
    expect(await usersWithEmail(email)).toHaveLength(0);
  });

  test("a challenge cannot be reused", async () => {
    const { nonce, difficulty } = await getChallenge();
    const n = solve(nonce, difficulty);
    const first = await post("/users/register", { ...newUser("first@test.local"), nonce, n });
    expect(first.status).toBe(201);

    const second = await post("/users/register", { ...newUser("second@test.local"), nonce, n });
    expect(second.status).toBe(401);
    expect(((await second.json()) as any).code).toBe("POW_CHALLENGE_INVALID");
    expect(await usersWithEmail("second@test.local")).toHaveLength(0);
  });

  test("an expired challenge answers 401 and creates no user", async () => {
    powService.ttlMs = -1;
    const { nonce, difficulty } = await getChallenge();
    powService.ttlMs = originalTtl;

    const email = "expired@test.local";
    const res = await post("/users/register", { ...newUser(email), nonce, n: solve(nonce, difficulty) });
    expect(res.status).toBe(401);
    expect(((await res.json()) as any).code).toBe("POW_CHALLENGE_EXPIRED");
    expect(await usersWithEmail(email)).toHaveLength(0);
  });

  test("a body without the proof of work fields answers 400", async () => {
    const res = await post("/users/register", newUser("nopow@test.local"));
    expect(res.status).toBe(400);
    expect(await usersWithEmail("nopow@test.local")).toHaveLength(0);
  });
});
