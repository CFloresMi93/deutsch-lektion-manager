import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { HTTP_STATUS } from "./lib/appError";
import { handleControllerError } from "./lib/controllerError";
import usersRouter from "./routers/users.router";
import collectionsRouter from "./routers/collections.router";
import statusRouter from "./routers/status.router";
import wordsRouter from "./routers/words.router";
import lexemesRouter from "./routers/lexemes.router";
import aiRouter from "./routers/ai.router";
import sentencesRouter from "./routers/sentences.router";

export const app = new Hono();

// v1 routes retired by specs/api-v2.md. They are gone from the routers, but two
// of them would otherwise reach `/collections/:id` (400 for a non-UUID id), so
// all nine answer the plain 404 explicitly, before auth and validation.
const RETIRED_ROUTES: ReadonlyArray<readonly [method: string, path: RegExp]> = [
  ["POST", /^\/collections\/[^/]+\/words$/],
  ["DELETE", /^\/collections\/erase-word$/],
  ["GET", /^\/collections\/search$/],
  ["GET", /^\/words\/by-collections$/],
  ["GET", /^\/words\/by-ids$/],
  ["GET", /^\/words\/exact$/],
  ["POST", /^\/words$/],
  ["POST", /^\/words\/raw$/],
  ["POST", /^\/ai\/enrich-word$/],
];

app.use(async (c, next) => {
  const retired = RETIRED_ROUTES.some(([method, path]) => method === c.req.method && path.test(c.req.path));
  return retired ? c.notFound() : next();
});

app.get("/health", (c) => c.json({ status: "ok" }, HTTP_STATUS.OK));

app.route("/status", statusRouter);

app.route("/users", usersRouter);
app.route("/collections", collectionsRouter);
app.route("/words", wordsRouter);
app.route("/lexemes", lexemesRouter);
app.route("/ai", aiRouter);
app.route("/sentences", sentencesRouter);

app.notFound((c) => c.json({ message: "Route not found" }, HTTP_STATUS.NOT_FOUND));

// Hono's json validator throws this before Zod runs when the body is empty or
// not valid JSON. Answer it like any other validation error (the body that
// @hono/zod-validator sends), not as an unexpected 500.
const MALFORMED_JSON_MESSAGE = "Malformed JSON in request body";

app.onError((err, c) => {
  if (err instanceof HTTPException && err.status === 400 && err.message === MALFORMED_JSON_MESSAGE) {
    const error = new z.ZodError([
      { code: "custom", path: [], message: MALFORMED_JSON_MESSAGE, input: undefined },
    ]);
    return c.json({ success: false, error }, HTTP_STATUS.BAD_REQUEST);
  }
  return handleControllerError(c, err, "Unexpected server error");
});
