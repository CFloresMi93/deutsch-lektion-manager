// AC-PRUEBAS-02: no TCP connection to PostgreSQL and no real Gemini request
// during `bun test`; any attempt fails.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import postgres from "postgres";
import { sql as drizzleSql } from "drizzle-orm";
import * as client from "../src/lib/client";
import * as pgliteClient from "./support/pglite-client";
import { fakeGemini } from "./support/fake-gemini";
import { geminiClient } from "../src/ai/client";
import { buildEnrichRequest } from "../src/ai/prompts/enrich";
import { parseEnrichOutput } from "../src/ai/schemas/enrich";

beforeAll(async () => {
  await pgliteClient.useFreshDatabase();
  fakeGemini.reset();
});

afterAll(() => fakeGemini.reset());

describe("network isolation", () => {
  test("DATABASE_URL points to a closed local port", () => {
    const url = new URL(process.env.DATABASE_URL!);
    expect(url.hostname).toBe("127.0.0.1");
    expect(url.port).toBe("1");
  });

  test("a real postgres-js connection attempt with DATABASE_URL fails", async () => {
    const sql = postgres(process.env.DATABASE_URL!, { max: 1, connect_timeout: 2 });
    let error: unknown = null;
    try {
      await sql`select 1`;
    } catch (e) {
      error = e;
    } finally {
      await sql.end({ timeout: 0 });
    }
    expect(error).not.toBeNull();
    expect(String((error as any)?.code ?? error)).toMatch(/ECONNREFUSED|CONNECT/);
  });

  test("src/lib/client.ts resolves to the in-memory PGlite client", async () => {
    expect(client.db as unknown).toBe(pgliteClient.db);
    expect(client.runInTransaction as unknown).toBe(pgliteClient.runInTransaction);
    const res = await client.db.execute(drizzleSql`select 1 as one`);
    expect((res as any).rows[0].one).toBe(1);
  });

  test("the Gemini SDK is the fake: calls are recorded, none is real", async () => {
    const out = parseEnrichOutput(await geminiClient.generateText("enrich", buildEnrichRequest("warten")));
    expect(out.entries).toEqual([]);
    expect(fakeGemini.calls).toHaveLength(1);
    expect(fakeGemini.realRequests).toBe(0);
  });

  test("a direct request to the Gemini API is blocked and counted", async () => {
    const before = fakeGemini.realRequests;
    await expect(
      fetch("https://generativelanguage.googleapis.com/v1beta/models", { method: "GET" }),
    ).rejects.toThrow(/Blocked real Gemini request/);
    expect(fakeGemini.realRequests).toBe(before + 1);
    fakeGemini.realRequests = before;
  });
});
