import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { sentencesController } from "../controllers/sentences.controller";
import { authGuard } from "../middlewares/auth.middleware";
import { sentencesQuerySchema } from "../validators/sentences.validator";

const router = new Hono();

router.use(authGuard);

router.get("/", zValidator("query", sentencesQuerySchema), sentencesController.forCollections);

export default router;
