// AC-PRUEBAS-10: outside tests, index.ts and src/lib/client.ts keep using postgres-js
// with DATABASE_URL. Runs index.ts in a subprocess (no preload, no mocks) against a
// closed local port and expects the same failure as today: log + exit code 1.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const ROOT = new URL("..", import.meta.url).pathname;

test("src/lib/client.ts still builds the db on postgres-js with DATABASE_URL", () => {
  const source = readFileSync(`${ROOT}src/lib/client.ts`, "utf8");
  expect(source).toContain('from "drizzle-orm/postgres-js"');
  expect(source).toContain("postgres(env.DATABASE_URL");
  expect(source).not.toContain("pglite");
});

test("index.ts with an unreachable DATABASE_URL fails like today (exit 1)", async () => {
  const proc = Bun.spawn([process.execPath, "index.ts"], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      ENV: "PROD",
      PORT: "6999",
      DATABASE_URL: "postgres://test@127.0.0.1:1/test",
      GEMINI_API_KEY: "test",
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const exitCode = await proc.exited;
  const out = (await new Response(proc.stdout).text()) + (await new Response(proc.stderr).text());
  expect(exitCode).toBe(1);
  expect(out).toContain("can't stand up");
  expect(out).toContain("ECONNREFUSED");
}, 20000);

test("index.ts with a malformed DATABASE_URL fails at env validation", async () => {
  const proc = Bun.spawn([process.execPath, "index.ts"], {
    cwd: ROOT,
    env: { PATH: process.env.PATH ?? "", ENV: "PROD", DATABASE_URL: "not-a-url", GEMINI_API_KEY: "test" },
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(await proc.exited).not.toBe(0);
}, 20000);
