// One case per route of src/app.ts: a valid request (2xx) and a request that
// fails input validation (400). tests/api/routes.test.ts runs every case and
// checks that app.routes has no route without one.
import { createHash } from "node:crypto";
import { expect } from "bun:test";
import { apiRequest } from "./contract-request";
import { createUserWithApiKey } from "./auth";
import { createCollection } from "./seed";
import { eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { senses } from "../../src/db/models/senses";
import { sentences } from "../../src/db/models/sentences";
import { fakeGemini } from "./fake-gemini";
import { aiJobsStore } from "../../src/ai/jobs/store";
import { jobWorker } from "../../src/ai/jobs/worker";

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


  // ---- collections (each case works on its own collection)
  {
    method: "POST",
    path: "/collections",
    ok: {
      status: 201,
      send: ({ headers }) => call("POST", "/collections", { headers, body: { name: "Küche", description: "Kochen" } }),
      check: (b) => expect(b.data).toMatchObject({ collection: { name: "Küche", description: "Kochen", wordCount: 0 }, items: [] }),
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
    method: "GET",
    path: "/words/search",
    ok: {
      status: 200,
      send: ({ headers }) => call("GET", "/words/search?q=arzt", { headers }),
      check: (b) => expect(b.data.lexemes[0].lemma).toBe("Arzt"),
    },
    badRequest: ({ headers }) => call("GET", "/words/search?q=a", { headers }),
  },
  {
    method: "POST",
    path: "/words/enrich",
    ok: {
      status: 200,
      // A seeded closed-class form: answered from the database, no AI
      send: ({ headers }) => call("POST", "/words/enrich", { headers, body: { word: "dem", context: null } }),
      check: (b) => expect(b.data).toMatchObject({ source: "database", lexemes: [{ lemma: "der" }] }),
    },
    badRequest: ({ headers }) => call("POST", "/words/enrich", { headers, body: { word: "" } }),
  },
  {
    method: "GET",
    path: "/lexemes/:id",
    ok: {
      status: 200,
      send: async ({ headers, ids }) => {
        const [sense] = await db.select().from(senses).where(eq(senses.id, ids.get("Arzt")!));
        return call("GET", `/lexemes/${sense!.lexemeId}`, { headers });
      },
      check: (b) => expect(b.data.lemma).toBe("Arzt"),
    },
    badRequest: ({ headers }) => call("GET", "/lexemes/not-a-uuid", { headers }),
  },
  {
    method: "PUT",
    path: "/lexemes/:id/override",
    ok: {
      status: 200,
      send: async ({ headers, ids }) => {
        const senseId = ids.get("Arzt")!;
        const [sense] = await db.select().from(senses).where(eq(senses.id, senseId));
        return call("PUT", `/lexemes/${sense!.lexemeId}/override`, {
          headers,
          body: { senses: [{ id: senseId, translations: ["médico", "doctor", "facultativo"] }] },
        });
      },
      check: (b) => expect(b.data.overridden).toBe(true),
    },
    badRequest: async ({ headers, ids }) => {
      const [sense] = await db.select().from(senses).where(eq(senses.id, ids.get("Arzt")!));
      return call("PUT", `/lexemes/${sense!.lexemeId}/override`, { headers, body: { lemma: "Ärztin" } });
    },
  },
  {
    method: "POST",
    path: "/lexemes/:id/override/ai",
    ok: {
      status: 200,
      send: async ({ headers, ids }) => {
        const [sense] = await db.select().from(senses).where(eq(senses.id, ids.get("Arzt")!));
        const arzt = {
          lemma: "Arzt",
          pos: "noun",
          noun: { gender: "r", plural: "Ärzte", genitiveSingular: "Arztes", number: "both", nDeclension: false },
          verb: null,
          adjective: null,
          senses: [
            {
              translations: ["médico", "galeno"],
              note: null,
              reflexive: "none",
              preposition: null,
              auxiliary: null,
              exampleDe: null,
              exampleEs: null,
            },
          ],
        };
        fakeGemini.respondWith({ analysis: "", entries: [arzt] });
        try {
          return await call("POST", `/lexemes/${sense!.lexemeId}/override/ai`, { headers, body: { comment: null } });
        } finally {
          fakeGemini.reset();
        }
      },
      check: (b) => expect(b.data.overridden).toBe(true),
    },
    badRequest: async ({ headers, ids }) => {
      const [sense] = await db.select().from(senses).where(eq(senses.id, ids.get("Arzt")!));
      return call("POST", `/lexemes/${sense!.lexemeId}/override/ai`, { headers, body: { comment: "x".repeat(201) } });
    },
  },
  {
    method: "DELETE",
    path: "/lexemes/:id/override",
    ok: {
      status: 200,
      send: async ({ headers, ids }) => {
        const [sense] = await db.select().from(senses).where(eq(senses.id, ids.get("Arzt")!));
        return call("DELETE", `/lexemes/${sense!.lexemeId}/override`, { headers });
      },
      check: (b) => expect(b.data.overridden).toBe(false),
    },
    badRequest: ({ headers }) => call("DELETE", "/lexemes/not-a-uuid/override", { headers }),
  },
  {
    method: "GET",
    path: "/ai/quota",
    ok: {
      status: 200,
      send: ({ headers }) => call("GET", "/ai/quota", { headers }),
      check: (b) => expect(b.data.functions.chat.limit).toBe(100),
    },
    badRequest: null,
    noInputReason: "GET /ai/quota reads no query, params or body",
  },
  {
    method: "POST",
    path: "/ai/collections",
    ok: {
      status: 202,
      send: async ({ headers, ids }) => {
        const res = await call("POST", "/ai/collections", { headers, body: { topic: "ir al médico", size: 10 } });
        ids.set("aiJob", ((await res.clone().json()) as any).data.jobId);
        // The shared worker runs the job now: let it end before other cases
        await jobWorker.idle();
        return res;
      },
      check: (b) => expect(b.data.jobId).toBeString(),
    },
    badRequest: ({ headers }) => call("POST", "/ai/collections", { headers, body: { topic: "ir al médico", size: 15 } }),
  },
  {
    method: "POST",
    path: "/ai/collections/:id/expand",
    ok: {
      status: 202,
      send: async ({ headers, userId }) => {
        const col = await createCollection(userId, "Expand");
        const res = await call("POST", `/ai/collections/${col.id}/expand`, { headers, body: { size: 10, hint: null } });
        await jobWorker.idle();
        return res;
      },
      check: (b) => expect(b.data.jobId).toBeString(),
    },
    badRequest: async ({ headers, userId }) => {
      const col = await createCollection(userId, "Expand bad");
      return call("POST", `/ai/collections/${col.id}/expand`, { headers, body: { size: 10, hint: "ab" } });
    },
  },
  {
    method: "POST",
    path: "/ai/review",
    ok: {
      status: 200,
      send: async ({ headers }) => {
        const [row] = await db
          .insert(sentences)
          .values({ de: "Ich gehe heute zum Arzt.", es: "Hoy voy al médico.", template: "Ich gehe heute zum Arzt.", slots: [], accepted: ["Ich gehe heute zum Arzt."] })
          .returning({ id: sentences.id });
        return call("POST", "/ai/review", { headers, body: { sentenceId: row!.id, answer: "ich gehe heute zum arzt" } });
      },
      check: (b) => expect(b.data).toMatchObject({ correct: true, added: false, cached: false }),
    },
    badRequest: ({ headers }) => call("POST", "/ai/review", { headers, body: { sentenceId: "not-a-uuid", answer: "x" } }),
  },
  {
    method: "POST",
    path: "/ai/chat",
    ok: {
      status: 200,
      send: async ({ headers }) => {
        fakeGemini.respondWith({ answer: "«mit» rige dativo.", example: { de: "Ich fahre mit dem Zug.", es: "Voy en tren." } });
        try {
          return await call("POST", "/ai/chat", { headers, body: { mode: "explain", text: "¿Por qué mit dem Zug?" } });
        } finally {
          fakeGemini.reset();
        }
      },
      check: (b) => expect(b.data).toMatchObject({ mode: "explain", cached: false }),
    },
    badRequest: ({ headers }) => call("POST", "/ai/chat", { headers, body: { mode: "explain", text: "x".repeat(301) } }),
  },
  {
    method: "GET",
    path: "/ai/jobs/:id",
    ok: {
      status: 200,
      send: async ({ headers, userId, ids }) => {
        const id =
          ids.get("aiJob") ??
          (await aiJobsStore.insert({ kind: "collection", payload: {}, userId, now: new Date() }));
        await jobWorker.idle();
        return call("GET", `/ai/jobs/${id}`, { headers });
      },
      check: (b) => expect(b.data.kind).toBe("collection"),
    },
    badRequest: ({ headers }) => call("GET", "/ai/jobs/not-a-uuid", { headers }),
  },
  {
    method: "GET",
    path: "/sentences",
    ok: {
      status: 200,
      send: async ({ headers, userId, ids }) => {
        const col = await createCollection(userId, "Sentences", [ids.get("Arzt")!]);
        const res = await call("GET", `/sentences?collectionIds=${col.id}`, { headers });
        // Arzt has no sentences: GET queues its job; let it end before other cases
        await jobWorker.idle();
        return res;
      },
      check: (b) => expect(b.data.preparing).toHaveLength(1),
    },
    badRequest: ({ headers }) => call("GET", "/sentences?collectionIds=not-a-uuid", { headers }),
  },
  {
    method: "GET",
    path: "/collections/items",
    ok: {
      status: 200,
      send: async ({ headers, userId, ids }) => {
        const col = await createCollection(userId, "Items", [ids.get("Arzt")!, ids.get("krank")!]);
        return call("GET", `/collections/items?ids=${col.id}`, { headers });
      },
      check: (b) => expect(b.data.items).toHaveLength(2),
    },
    badRequest: ({ headers }) => call("GET", "/collections/items?ids=", { headers }),
  },
  {
    method: "POST",
    path: "/collections/:id/items",
    ok: {
      status: 200,
      send: async ({ headers, userId, ids }) => {
        const col = await createCollection(userId, "Add items");
        return call("POST", `/collections/${col.id}/items`, { headers, body: { senseIds: [ids.get("Arzt")!] } });
      },
      check: (b) => expect(b.data.items).toHaveLength(1),
    },
    badRequest: async ({ headers, userId }) => {
      const col = await createCollection(userId, "Add nothing");
      return call("POST", `/collections/${col.id}/items`, { headers, body: { senseIds: [] } });
    },
  },
  {
    method: "DELETE",
    path: "/collections/:id/items/:senseId",
    ok: {
      status: 200,
      send: async ({ headers, userId, ids }) => {
        const col = await createCollection(userId, "Remove item", [ids.get("Arzt")!]);
        return call("DELETE", `/collections/${col.id}/items/${ids.get("Arzt")!}`, { headers });
      },
      check: (b) => expect(b.data).toEqual({ removed: true }),
    },
    badRequest: async ({ headers, userId }) => {
      const col = await createCollection(userId, "Remove nothing");
      return call("DELETE", `/collections/${col.id}/items/not-a-uuid`, { headers });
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
        const col = await createCollection(userId, "Read me", [ids.get("Leute")!]);
        return call("GET", `/collections/${col.id}`, { headers });
      },
      check: (b) => expect(b.data.collection).toMatchObject({ name: "Read me", wordCount: 1 }),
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
      check: (b) => expect(b.data.collection).toMatchObject({ name: "New name", description: null }),
    },
    badRequest: async ({ headers, userId }) => {
      const col = await createCollection(userId, "Patch nothing");
      return call("PATCH", `/collections/${col.id}`, { headers, body: {} });
    },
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
];
