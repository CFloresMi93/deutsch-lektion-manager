// AC-CONTRATO-01 / AC-CONTRATO-02: `bun run contract --check` passes on the repo
// and fails naming the route when a response schema changed without regenerating.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { contractRoutes, type ContractRoute } from "../../src/contract/routes";
import { buildOpenApi, diffContracts, serializeContract } from "../../src/contract/openapi";

const ROOT = new URL("../..", import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), "contract-check-"));

afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function runCheck(extra: string[] = []) {
  const proc = Bun.spawnSync(["bun", "run", "scripts/contract.ts", "--check", ...extra], {
    cwd: ROOT,
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "" },
  });
  return { code: proc.exitCode, out: proc.stdout.toString() + proc.stderr.toString() };
}

/** The registry with the 200 body of GET /health changed (a new field). */
function routesWithChangedHealth(): ContractRoute[] {
  return contractRoutes.map((route) =>
    route.method === "GET" && route.path === "/health"
      ? {
          ...route,
          responses: {
            ...route.responses,
            200: {
              description: "The process is running",
              schema: z.strictObject({ status: z.literal("ok"), uptime: z.number() }),
            },
          },
        }
      : route,
  );
}

describe("contract --check", () => {
  test("AC-CONTRATO-01: exits 0 on the committed contract", () => {
    const { code, out } = runCheck();
    expect(out).toContain("contract up to date");
    expect(code).toBe(0);
  });

  test("AC-CONTRATO-02: a changed response schema without regenerating exits 1 and names the route", async () => {
    // The file on disk was generated from a registry whose GET /health body differs
    // from the code: the same situation as editing src/contract/ and not regenerating.
    const stale = join(tmp, "stale.json");
    await Bun.write(stale, serializeContract(buildOpenApi(routesWithChangedHealth())));

    const { code, out } = runCheck(["--file", stale]);
    expect(code).toBe(1);
    expect(out).toContain("GET /health");
    expect(out).not.toContain("POST /users/login");
  });

  test("AC-CONTRATO-02: a changed shared schema without regenerating exits 1 and names the routes that use it", async () => {
    // The file on disk has an older CollectionSummary (one field less): the same
    // situation as editing a schema in contractSchemas and not regenerating.
    const doc: any = buildOpenApi(contractRoutes);
    delete doc.components.schemas.CollectionSummary.properties.authorName;
    const stale = join(tmp, "stale-shared.json");
    await Bun.write(stale, serializeContract(doc));

    const { code, out } = runCheck(["--file", stale]);
    expect(code).toBe(1);
    expect(out).toContain("components.schemas.CollectionSummary: differs");
    expect(out).toContain("GET /collections: uses changed schema CollectionSummary");
    expect(out).not.toContain("GET /health");
    expect(out).not.toContain("components: differs");
  });

  test("diffContracts follows $ref between schemas to name indirect users", () => {
    const expected: any = buildOpenApi(contractRoutes);
    const actual = structuredClone(expected);
    // GET /collections uses CollectionWord only through CollectionSummary.
    actual.components.schemas.CollectionWord.properties.extra = { type: "string" };
    expect(diffContracts(expected, actual)).toEqual([
      "components.schemas.CollectionWord: differs",
      "GET /collections: uses changed schema CollectionSummary",
      "DELETE /collections/erase-word: uses changed schema CollectionWord",
      "POST /collections/{id}/save: uses changed schema CollectionSummary",
      "POST /collections/{id}/words: uses changed schema CollectionWord",
    ]);

    // Noun is used through GroupedWords, and GroupedWords through WordEnrichment.
    const nounChanged = structuredClone(expected);
    nounChanged.components.schemas.Noun.properties.extra = { type: "string" };
    const lines = diffContracts(expected, nounChanged);
    expect(lines[0]).toBe("components.schemas.Noun: differs");
    for (const route of ["POST /words", "GET /words/by-ids", "GET /words/exact", "GET /words/by-collections"]) {
      expect(lines.some((line) => line.startsWith(`${route}: uses changed schema`))).toBe(true);
    }
    expect(lines.some((line) => line.startsWith("GET /collections"))).toBe(false);
  });

  test("a missing contract file exits 1", () => {
    const { code, out } = runCheck(["--file", join(tmp, "missing.json")]);
    expect(code).toBe(1);
    expect(out).toContain("does not exist");
  });

  test("diffContracts names only the changed operation", async () => {
    const committed = await Bun.file(`${ROOT}contract/openapi.json`).json();
    expect(diffContracts(buildOpenApi(contractRoutes), committed)).toEqual([]);
    expect(diffContracts(buildOpenApi(routesWithChangedHealth()), committed)).toEqual([
      "GET /health: differs",
    ]);
  });

  test("the generated text is stable: sorted keys, 2-space indent", () => {
    const text = serializeContract(buildOpenApi(contractRoutes));
    expect(serializeContract(JSON.parse(text))).toBe(text);
    expect(text.split("\n")[1]).toMatch(/^ {2}"components": \{$/);
  });
});
