import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { wordEnrichmentController } from "../controllers/word-enrichment.controller";
import { WordInputSchema } from "../validators/ai.validators";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

router.use(authGuard);

router.post("/enrich", zValidator("json", WordInputSchema), wordEnrichmentController.enrich);

export default router;
