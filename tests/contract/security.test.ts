// AC-CONTRATO-05: routes protected by authGuard declare the x-api-key security;
// /users/login, /users/register and /users/pow/challenge do not. Which routes
// are protected is measured on the app itself: without a key, authGuard
// answers 401 { message: "No se proporcionó una API Key" } before anything else.
import { beforeAll, describe, expect, test } from "bun:test";
import { app } from "../../src/app";
import { contractRoutes } from "../../src/contract/routes";
import { API_KEY_SCHEME, toOpenApiPath } from "../../src/contract/openapi";
import { useFreshDatabase } from "../support/pglite-client";

const ROOT = new URL("../..", import.meta.url).pathname;
const doc: any = await Bun.file(`${ROOT}contract/openapi.json`).json();

const NO_KEY = { message: "No se proporcionó una API Key" };
const SAMPLE_ID = "00000000-0000-7000-8000-000000000000";

/** Whether the app answers authGuard's 401 to a request without x-api-key. */
async function isGuarded(method: string, path: string) {
  const res = await app.request(path.replace(/:[A-Za-z0-9_]+/g, SAMPLE_ID), {
    method,
    headers: { "content-type": "application/json" },
    body: method === "GET" ? undefined : "{}",
  });
  if (res.status !== 401) return false;
  return JSON.stringify(await res.json()) === JSON.stringify(NO_KEY);
}

beforeAll(() => useFreshDatabase());

describe("AC-CONTRATO-05: x-api-key exactly on authGuard routes", () => {
  test("each route declares security if and only if authGuard protects it", async () => {
    const mismatches: string[] = [];
    for (const route of contractRoutes) {
      const guarded = await isGuarded(route.method, route.path);
      const op = doc.paths[toOpenApiPath(route.path)][route.method.toLowerCase()];
      const declared = JSON.stringify(op.security) === JSON.stringify([{ [API_KEY_SCHEME]: [] }]);
      if (route.auth !== guarded || declared !== guarded) {
        mismatches.push(`${route.method} ${route.path} guarded=${guarded} auth=${route.auth} declared=${declared}`);
      }
      if (!guarded) expect(op.security).toBeUndefined();
    }
    expect(mismatches).toEqual([]);
  });

  test("login, register and pow challenge are public; the rest of /users, /words, /lexemes, /collections and /ai are protected", () => {
    expect(doc.paths["/users/login"].post.security).toBeUndefined();
    expect(doc.paths["/users/register"].post.security).toBeUndefined();
    expect(doc.paths["/users/pow/challenge"].post.security).toBeUndefined();
    expect(doc.paths["/health"].get.security).toBeUndefined();
    expect(doc.paths["/status"].get.security).toBeUndefined();

    const protectedOps = contractRoutes.filter((r) => /^\/(words|lexemes|collections|ai)(\/|$)/.test(r.path));
    expect(protectedOps.length).toBe(18);
    for (const r of [...protectedOps, { method: "PATCH", path: "/users/me" }]) {
      expect(doc.paths[toOpenApiPath(r.path)][r.method.toLowerCase()].security).toEqual([
        { [API_KEY_SCHEME]: [] },
      ]);
    }
  });
});
