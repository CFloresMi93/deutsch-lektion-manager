import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { HTTP_STATUS } from "./lib/appError";
import { handleControllerError } from "./lib/controllerError";
import usersRouter from "./routers/users.router";
import collectionsRouter from "./routers/collections.router";
import wordsRouter from "./routers/words.router";
import wordEnrichmentRouter from "./routers/word-enrichment.router";
import aiRouter from "./routers/ai.router";
import statusRouter from "./routers/status.router";

export const app = new Hono();

app.get("/health", (c) => c.json({ status: "ok" }, HTTP_STATUS.OK));

app.route("/status", statusRouter);

app.route("/users", usersRouter);
app.route("/collections", collectionsRouter);
app.route("/words", wordsRouter);
app.route("/words", wordEnrichmentRouter);
app.route("/ai", aiRouter);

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
