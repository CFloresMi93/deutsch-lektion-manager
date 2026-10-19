import { Hono } from "hono";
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

app.onError((err, c) => handleControllerError(c, err, "Unexpected server error"));
