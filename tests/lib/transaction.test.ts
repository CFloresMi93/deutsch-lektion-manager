// F047: a nested runInTransaction reuses the active transaction as a savepoint.
// Runs the shared runner (src/lib/transaction.ts) on PGlite, the same code that
// src/lib/client.ts uses in production.
import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inArray } from "drizzle-orm";
import { afterCommit, db, runInTransaction } from "../../src/lib/client";
import { lexemes } from "../../src/db/_index";
import { useFreshDatabase } from "../support/pglite-client";

beforeAll(async () => {
  await useFreshDatabase();
});

const insertWord = (lemma: string) => db.insert(lexemes).values({ lemma, pos: "adverb" }).returning();
const stored = async (...names: string[]) =>
  (await db.select({ lemma: lexemes.lemma }).from(lexemes).where(inArray(lexemes.lemma, names)))
    .map((r) => r.lemma)
    .sort();

describe("F047: nested runInTransaction", () => {
  test("a failure after a nested transaction rolls back what the nested one wrote", async () => {
    const outer = runInTransaction(async () => {
      await insertWord("aussen");
      await runInTransaction(async () => {
        await insertWord("innen");
      });
      throw new Error("outer step failed");
    });
    await expect(outer).rejects.toThrow("outer step failed");
    expect(await stored("aussen", "innen")).toEqual([]);
  });

  test("a caught failure inside the nested transaction keeps the outer one going", async () => {
    await runInTransaction(async () => {
      await insertWord("vorher");
      await runInTransaction(async () => {
        await insertWord("verworfen");
        throw new Error("inner step failed");
      }).catch(() => undefined);
      await insertWord("nachher");
    });
    expect(await stored("vorher", "verworfen", "nachher")).toEqual(["nachher", "vorher"]);
  });

  test("without nesting it commits on success and rolls back on failure, as before", async () => {
    await runInTransaction(async () => {
      await insertWord("einzeln");
    });
    await expect(
      runInTransaction(async () => {
        await insertWord("abgebrochen");
        throw new Error("failed");
      }),
    ).rejects.toThrow("failed");
    expect(await stored("einzeln", "abgebrochen")).toEqual(["einzeln"]);
  });

  test("production client.ts and the PGlite client use the same shared runner", () => {
    const root = new URL("../../", import.meta.url).pathname;
    for (const file of ["src/lib/client.ts", "tests/support/pglite-client.ts"]) {
      const source = readFileSync(`${root}${file}`, "utf8");
      expect(source).toContain("createTransactionRunner(");
      expect(source).not.toContain(".transaction(");
    }
  });
});

describe("afterCommit", () => {
  test("runs after the outermost commit, never on rollback, right away outside a transaction", async () => {
    const order: string[] = [];
    await runInTransaction(async () => {
      await runInTransaction(async () => {
        afterCommit(() => order.push("nested"));
      });
      afterCommit(() => order.push("outer"));
      order.push("body done");
    });
    expect(order).toEqual(["body done", "nested", "outer"]);

    const rolledBack: string[] = [];
    await runInTransaction(async () => {
      afterCommit(() => rolledBack.push("never"));
      throw new Error("rollback");
    }).catch(() => undefined);
    expect(rolledBack).toEqual([]);

    const outside: string[] = [];
    afterCommit(() => outside.push("now"));
    expect(outside).toEqual(["now"]);
  });
});
