// Loaded by `bun test` before any test file (bunfig.toml). Order matters:
// 1. Fake env, overriding anything Bun auto-loaded from a .env file, so nothing
//    can reach a real database or Gemini.
process.env.ENV = "PROD";
process.env.DATABASE_URL = "postgres://test@127.0.0.1:1/test";
process.env.GEMINI_API_KEY = "test";

// 2. Swap src/lib/client.ts (postgres-js) for the in-memory PGlite client.
import { mock } from "bun:test";
const pgliteClient = await import("./support/pglite-client");
mock.module("../src/lib/client.ts", () => ({
  db: pgliteClient.db,
  runInTransaction: pgliteClient.runInTransaction,
  outsideTransaction: pgliteClient.outsideTransaction,
  afterCommit: pgliteClient.afterCommit,
}));

// 3. Swap the Gemini SDK for the fake (fixed answers, recorded calls) and make any
//    real request to a Gemini host fail and be counted.
const fakeGeminiModule = await import("./support/fake-gemini");
mock.module("@google/genai", () => ({ GoogleGenAI: fakeGeminiModule.GoogleGenAI }));
fakeGeminiModule.installGeminiNetworkGuard();

// 4. Every process starts with a migrated database; test files that need a clean
//    one call useFreshDatabase() in beforeAll/beforeEach.
await pgliteClient.useFreshDatabase();
