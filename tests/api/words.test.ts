import { beforeAll, describe, expect, test } from "bun:test";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { seedWords } from "../support/seed";

let headers: Record<string, string>;

beforeAll(async () => {
  await useFreshDatabase();
  await seedWords();
  ({ headers } = await createUserWithApiKey());
});

describe("AC-PRUEBAS-05: GET /words/search over the seeds", () => {
  test("q=bahn returns every word containing «bahn», prefix matches first", async () => {
    const res = await apiRequest("/words/search?q=bahn", { headers });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.message).toBe("Search results retrieved successfully");
    const words = body.data.map((w: any) => w.word);
    expect(new Set(words)).toEqual(new Set(["Bahnhof", "Straßenbahn"]));
    expect(words[0]).toBe("Bahnhof");
    const bahnhof = body.data[0];
    expect(bahnhof.type).toBe("noun");
    expect(bahnhof.meanings).toEqual(["estación de tren"]);
  });

  test("limit caps the number of results", async () => {
    const res = await apiRequest("/words/search?q=bahn&limit=1", { headers });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data).toHaveLength(1);
  });

  test("missing q is a 400", async () => {
    const res = await apiRequest("/words/search", { headers });
    expect(res.status).toBe(400);
  });

  test("without x-api-key it is a 401", async () => {
    const res = await apiRequest("/words/search?q=bahn");
    expect(res.status).toBe(401);
  });
});
