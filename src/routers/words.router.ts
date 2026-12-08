import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { wordsController } from "../controllers/words.controller";
import { wordSearchQuerySchema } from "../validators/words.validator";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

router.use(authGuard);

router.get("/search", zValidator("query", wordSearchQuerySchema), wordsController.search);

export default router;
