import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { statusController } from "../controllers/status.controller";
import { statusQuerySchema } from "../validators/status.validator";

const router = new Hono();

// Public on purpose: monitoring must reach it without an API key
router.get("/", zValidator("query", statusQuerySchema), statusController.get);

export default router;
