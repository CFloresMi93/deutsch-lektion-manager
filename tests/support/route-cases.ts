// One case per route of src/app.ts: a valid request (2xx) and a request that
// fails input validation (400). tests/api/routes.test.ts runs every case and
// checks that app.routes has no route without one.
import { createHash } from "node:crypto";
import { expect } from "bun:test";
import { apiRequest } from "./contract-request";
import { createUserWithApiKey } from "./auth";
import { createCollection } from "./seed";
import { DEFAULT_GEMINI_OUTPUT } from "./fake-gemini";

export type RouteContext = {
  headers: Record<string, string>;
  userId: string;
  ids: Map<string, string>;
};

type Send = (ctx: RouteContext) => Response | Promise<Response>;

export type RouteCase = {
  method: string;
  path: string;
  ok: { status: number; send: Send; check?: (body: any) => void };
  /** null only for routes that read no input at all (nothing to validate). */
  badRequest: Send | null;
  noInputReason?: string;
};

type RequestOptions = { headers?: Record<string, string>; body?: unknown };

export function call(method: string, path: string, { headers = {}, body }: RequestOptions = {}) {
  return apiRequest(path, {
    method,
    headers: body === undefined ? headers : { ...headers, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Solves a proof-of-work challenge (the caller sets a low difficulty). */
export function solvePow(nonce: string, difficulty: number) {
  const prefix = "0".repeat(difficulty);
  for (let n = 0; ; n++) {
    if (createHash("sha256").update(nonce + n).digest("hex").startsWith(prefix)) return n;
  }
}

const NEW_NOUN = {
  type: "noun",
  word: "Zug",
  meanings: ["tren"],
  data: { gender: "r", plural: "Züge", isNDeclension: false },
};

const NEW_ADVERB = { type: "adverb", word: "morgen", meanings: ["mañana"] };

export const ROUTE_CASES: RouteCase[] = [
  // ---- health and status (public)
  {
    method: "GET",
    path: "/health",
    ok: { status: 200, send: () => call("GET", "/health") },
    badRequest: null,
    noInputReason: "GET /health reads no query, params or body",
  },
  {
    method: "GET",
    path: "/status",
    ok: { status: 200, send: () => call("GET", "/status?verbose=true"),
      check: (b) => expect(b.data.database.status).toBe("up"),
    },
    badRequest: () => call("GET", "/status?verbose=maybe"),
  },

  // ---- users
  {
    method: "POST",
    path: "/users/pow/challenge",
    ok: { status: 200, send: () => call("POST", "/users/pow/challenge") },
    badRequest: null,
    noInputReason: "POST /users/pow/challenge takes no body",
  },
  {
    method: "POST",
    path: "/users/register",
    ok: {
      status: 201,
      send: async () => {
        const challenge = (await (await call("POST", "/users/pow/challenge")).json()) as any;
        const { nonce, difficulty } = challenge.data;
        return call("POST", "/users/register", {
          body: {
            name: "Jonas",
            email: `${crypto.randomUUID()}@test.local`,
            password: "secret-password",
            nonce,
            n: solvePow(nonce, difficulty),
          },
        });
      },
    },
    badRequest: () =>
      call("POST", "/users/register", { body: { name: "", email: "nope", password: "short", nonce: "", n: -1 } }),
  },
  {
    method: "POST",
    path: "/users/login",
    ok: {
      status: 200,
      send: async () => {
        const { email, password } = await createUserWithApiKey("Login");
        return call("POST", "/users/login", { body: { email, password } });
      },
    },
    badRequest: () => call("POST", "/users/login", { body: { email: "not-an-email" } }),
  },
  {
    method: "PATCH",
    path: "/users/me",
    ok: {
      status: 200,
      send: async () => {
        const { headers } = await createUserWithApiKey("Before");
        return call("PATCH", "/users/me", { headers, body: { name: "After" } });
      },
      check: (b) => expect(b.data).toMatchObject({ name: "After" }),
    },
    badRequest: ({ headers }) => call("PATCH", "/users/me", { headers, body: {} }),
  },

  // ---- words
  {
    method: "POST",
    path: "/words",
    ok: { status: 201, send: ({ headers }) => call("POST", "/words", { headers, body: [NEW_NOUN] }),
      check: (b) => expect(b.data.nouns.map((w: any) => w.word)).toEqual(["Zug"]),
    },
    badRequest: ({ headers }) =>
      call("POST", "/words", { headers, body: [{ type: "noun", word: "Zug", meanings: [] }] }),
  },
  {
    method: "POST",
    path: "/words/raw",
    ok: { status: 201, send: ({ headers }) => call("POST", "/words/raw", { headers, body: [NEW_ADVERB] }),
      check: (b) => expect(b.data[0]).toMatchObject({ word: "morgen", type: "adverb" }),
    },
    badRequest: ({ headers }) => call("POST", "/words/raw", { headers, body: [] }),
  },
  {
    method: "GET",
    path: "/words/by-ids",
    ok: {
      status: 200,
      send: ({ headers, ids }) =>
        call("GET", `/words/by-ids?ids=${ids.get("Bahnhof")},${ids.get("sprechen")}`, { headers }),
      check: (b) => {
        expect(b.data.nouns.map((w: any) => w.word)).toEqual(["Bahnhof"]);
        expect(b.data.verbs.map((w: any) => w.word)).toEqual(["sprechen"]);
      },
    },
    badRequest: ({ headers }) => call("GET", "/words/by-ids?ids=not-a-uuid", { headers }),
  },
  {
    method: "GET",
    path: "/words/search",
    ok: { status: 200, send: ({ headers }) => call("GET", "/words/search?q=bahn&limit=5", { headers }),
      check: (b) => expect(b.data.map((w: any) => w.word)).toContain("Straßenbahn"),
    },
    badRequest: ({ headers }) => call("GET", "/words/search?q=bahn&limit=0", { headers }),
  },
  {
    method: "GET",
    path: "/words/exact",
    ok: { status: 200, send: ({ headers }) => call("GET", "/words/exact?word=Haus", { headers }),
      check: (b) => expect(b.data.nouns[0]).toMatchObject({ word: "Haus", plural: "Häuser" }),
    },
    badRequest: ({ headers }) => call("GET", "/words/exact", { headers }),
  },
  {
    method: "GET",
    path: "/words/by-collections",
    ok: {
      status: 200,
      send: async ({ headers, userId, ids }) => {
        const col = await createCollection(userId, "Verkehr", [ids.get("Bahnhof")!, ids.get("fahren")!]);
        return call("GET", `/words/by-collections?ids=${col.id}`, { headers });
      },
      check: (b) => {
        expect(b.data.nouns.map((w: any) => w.word)).toEqual(["Bahnhof"]);
        expect(b.data.verbs.map((w: any) => w.word)).toEqual(["fahren"]);
      },
    },
    badRequest: ({ headers }) => call("GET", "/words/by-collections?ids=", { headers }),
  },
  // ---- collections (each case works on its own collection)
  {
    method: "POST",
    path: "/collections",
    ok: {
      status: 201,
      send: ({ headers }) => call("POST", "/collections", { headers, body: { name: "Küche", description: "Kochen" } }),
      check: (b) => expect(b.data).toMatchObject({ name: "Küche", description: "Kochen" }),
    },
    badRequest: ({ headers }) => call("POST", "/collections", { headers, body: { name: "" } }),
  },
  {
    method: "GET",
    path: "/collections",
    ok: {
      status: 200,
      send: async ({ headers, userId }) => {
        await createCollection(userId, "Mine");
        return call("GET", "/collections", { headers });
      },
      check: (b) => expect(b.data.map((c: any) => c.name)).toContain("Mine"),
    },
    badRequest: null,
    noInputReason: "GET /collections reads no query, params or body (the user comes from x-api-key)",
  },
  {
    method: "GET",
    path: "/collections/search",
    ok: {
      status: 200,
      send: async ({ headers, userId }) => {
        await createCollection(userId, "Reisen");
        return call("GET", "/collections/search?name=Reisen", { headers });
      },
      check: (b) => expect(b.data.map((c: any) => c.name)).toContain("Reisen"),
    },
    badRequest: ({ headers }) => call("GET", "/collections/search?name=", { headers }),
  },
  {
    method: "GET",
    path: "/collections/community",
    ok: {
      status: 200,
      send: ({ headers }) => call("GET", "/collections/community?limit=5", { headers }),
      check: (b) => {
        expect(Array.isArray(b.data.items)).toBe(true);
        expect(typeof b.data.total).toBe("number");
      },
    },
    badRequest: ({ headers }) => call("GET", "/collections/community?limit=0", { headers }),
  },
  {
    method: "POST",
    path: "/collections/:id/words",
    ok: {
      status: 201,
      send: async ({ headers, userId, ids }) => {
        const col = await createCollection(userId, "Add words");
        return call("POST", `/collections/${col.id}/words`, {
          headers,
          body: { wordId: [ids.get("Haus")!, ids.get("schnell")!] },
        });
      },
      check: (b) => expect(b.data).toHaveLength(2),
    },
    badRequest: async ({ headers, userId }) => {
      const col = await createCollection(userId, "Add bad words");
      return call("POST", `/collections/${col.id}/words`, { headers, body: { wordId: [] } });
    },
  },
  {
    method: "POST",
    path: "/collections/:id/save",
    ok: {
      status: 200,
      send: async ({ headers }) => {
        const author = await createUserWithApiKey(`Author ${crypto.randomUUID()}`);
        const col = await createCollection(author.user.id, "Save me");
        return call("POST", `/collections/${col.id}/save`, { headers });
      },
      check: (b) => expect(b.data).toMatchObject({ name: "Save me", owner: false }),
    },
    badRequest: ({ headers }) => call("POST", "/collections/not-a-uuid/save", { headers }),
  },
  {
    method: "DELETE",
    path: "/collections/:id/save",
    ok: {
      status: 200,
      send: async ({ headers }) => {
        const author = await createUserWithApiKey(`Author ${crypto.randomUUID()}`);
        const col = await createCollection(author.user.id, "Unsave me");
        const saved = await call("POST", `/collections/${col.id}/save`, { headers });
        expect(saved.status).toBe(200);
        return call("DELETE", `/collections/${col.id}/save`, { headers });
      },
    },
    badRequest: ({ headers }) => call("DELETE", "/collections/123/save", { headers }),
  },
  {
    method: "GET",
    path: "/collections/:id",
    ok: {
      status: 200,
      send: async ({ headers, userId, ids }) => {
        const col = await createCollection(userId, "Read me", [ids.get("Milch")!]);
        return call("GET", `/collections/${col.id}`, { headers });
      },
      check: (b) => expect(b.data).toMatchObject({ name: "Read me" }),
    },
    badRequest: ({ headers }) => call("GET", "/collections/not-a-uuid", { headers }),
  },
  {
    method: "PATCH",
    path: "/collections/:id",
    ok: {
      status: 200,
      send: async ({ headers, userId }) => {
        const col = await createCollection(userId, "Old name", [], "old");
        return call("PATCH", `/collections/${col.id}`, { headers, body: { name: "New name", description: null } });
      },
      check: (b) => expect(b.data).toMatchObject({ name: "New name", description: null }),
    },
    badRequest: async ({ headers, userId }) => {
      const col = await createCollection(userId, "Patch nothing");
      return call("PATCH", `/collections/${col.id}`, { headers, body: {} });
    },
  },
  {
    method: "DELETE",
    path: "/collections/erase-word",
    ok: {
      status: 200,
      send: async ({ headers, userId, ids }) => {
        const col = await createCollection(userId, "Erase", [ids.get("Fenster")!, ids.get("gut")!]);
        return call("DELETE", "/collections/erase-word", {
          headers,
          body: { collectionId: col.id, wordId: ids.get("Fenster")! },
        });
      },
    },
    badRequest: ({ headers, ids }) =>
      call("DELETE", "/collections/erase-word", { headers, body: { collectionId: "nope", wordId: ids.get("gut")! } }),
  },
  {
    method: "DELETE",
    path: "/collections/:id",
    ok: {
      status: 200,
      send: async ({ headers, userId }) => {
        const col = await createCollection(userId, "Delete me");
        return call("DELETE", `/collections/${col.id}`, { headers });
      },
    },
    badRequest: ({ headers }) => call("DELETE", "/collections/123", { headers }),
  },

  // ---- AI enrichment (fake Gemini from tests/support/fake-gemini.ts)
  {
    method: "POST",
    path: "/words/enrich",
    ok: {
      status: 200,
      send: ({ headers }) => call("POST", "/words/enrich", { headers, body: { word: "warten" } }),
      check: (b) => expect(b.data.words.verbs.map((w: any) => w.word)).toContain("warten"),
    },
    badRequest: ({ headers }) => call("POST", "/words/enrich", { headers, body: { word: 42 } }),
  },
  {
    method: "POST",
    path: "/ai/enrich-word",
    ok: {
      status: 200,
      send: ({ headers }) => call("POST", "/ai/enrich-word", { headers, body: { word: "warten" } }),
      check: (b) => expect(b.data).toEqual(DEFAULT_GEMINI_OUTPUT),
    },
    badRequest: ({ headers }) => call("POST", "/ai/enrich-word", { headers, body: { context: "ohne Wort" } }),
  },
];
