import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { aiController } from "../controllers/ai.controller";
import { WordInputSchema } from "../validators/ai.validators";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

router.use(authGuard);

router.post("/enrich-word", zValidator("json", WordInputSchema), aiController.enrichWord);

export default router;
