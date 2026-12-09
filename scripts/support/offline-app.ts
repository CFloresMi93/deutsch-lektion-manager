// Loads the Hono app for scripts (smoke check, automatic scenario) without a real
// database or network, the same way tests/preload.ts does for `bun test`:
// fake env, in-memory PGlite instead of postgres-js, fake Gemini SDK, and any
// outgoing fetch blocked. Never reads .env files.
import { mock } from "bun:test";

process.env.ENV = "PROD";
process.env.DATABASE_URL = "postgres://test@127.0.0.1:1/test";
process.env.GEMINI_API_KEY = "test";

const pgliteClient = await import("../../tests/support/pglite-client");
mock.module("../../src/lib/client.ts", () => ({
  db: pgliteClient.db,
  runInTransaction: pgliteClient.runInTransaction,
  outsideTransaction: pgliteClient.outsideTransaction,
  afterCommit: pgliteClient.afterCommit,
}));

const fakeGeminiModule = await import("../../tests/support/fake-gemini");
mock.module("@google/genai", () => ({ GoogleGenAI: fakeGeminiModule.GoogleGenAI }));

// No network at all: app.request() never needs fetch.
globalThis.fetch = Object.assign(
  (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    throw new Error(`Network disabled in offline scripts: ${url}`);
  }) as unknown as typeof fetch,
  globalThis.fetch,
);

await pgliteClient.useFreshDatabase();

export const { app } = await import("../../src/app");

/** Sends a request to the app in memory and returns status plus parsed JSON body. */
export async function call(
  method: string,
  path: string,
  { headers = {}, body }: { headers?: Record<string, string>; body?: unknown } = {},
) {
  const res = await app.request(path, {
    method,
    headers: body === undefined ? headers : { ...headers, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json };
}
