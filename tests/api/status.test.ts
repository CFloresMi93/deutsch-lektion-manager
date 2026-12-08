// GET /status database size and GET /health without queries (specs/ia-control.md AC-IA-10).
import { afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { DB_GENERATION_STOP_RATIO, DB_LIMIT_BYTES } from "../../src/ai/config";
import { databaseStorage, isDatabaseNearLimit } from "../../src/ai/storage";
import { apiRequest } from "../support/contract-request";
import { currentClient, useFreshDatabase } from "../support/pglite-client";

beforeAll(() => useFreshDatabase());

describe("GET /status", () => {
  test("includes database size, limit and usage, and AI availability", async () => {
    const res = await apiRequest("/status");
    expect(res.status).toBe(200);
    const { database, ai } = ((await res.json()) as any).data;

    const [row] = (await currentClient().query<{ size: number }>("select pg_database_size(current_database()) as size")).rows;
    expect(database.sizeBytes).toBe(Number(row!.size));
    expect(database.sizeBytes).toBeGreaterThan(0);
    expect(database.limitBytes).toBe(DB_LIMIT_BYTES);
    expect(database.usage).toBeCloseTo(database.sizeBytes / DB_LIMIT_BYTES, 10);
    expect(ai).toEqual({ available: true });
  });
});

describe("GET /health", () => {
  test("answers without any database query", async () => {
    const client = currentClient();
    const spies = (["query", "exec", "transaction"] as const).map((m) => spyOn(client, m));
    try {
      const res = await apiRequest("/health");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: "ok" });
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });

  test("the spy does see the queries of /status (control)", async () => {
    const spy = spyOn(currentClient(), "query");
    try {
      await apiRequest("/status");
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe("isDatabaseNearLimit", () => {
  afterEach(() => {
    (databaseStorage.size as any).mockRestore?.();
  });

  test("false for the small test database", async () => {
    expect(await isDatabaseNearLimit()).toBe(false);
  });

  test("true from the stop ratio on", async () => {
    const at = (usage: number) => ({ sizeBytes: usage * DB_LIMIT_BYTES, limitBytes: DB_LIMIT_BYTES, usage });
    const spy = spyOn(databaseStorage, "size");
    spy.mockResolvedValueOnce(at(DB_GENERATION_STOP_RATIO));
    expect(await isDatabaseNearLimit()).toBe(true);
    spy.mockResolvedValueOnce(at(DB_GENERATION_STOP_RATIO - 0.01));
    expect(await isDatabaseNearLimit()).toBe(false);
  });
});
