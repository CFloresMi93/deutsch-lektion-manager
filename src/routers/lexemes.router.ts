import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { dictionaryController } from "../controllers/dictionary.controller";
import { lexemeIdParamSchema } from "../validators/dictionary.validator";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

router.use(authGuard);

router.get("/:id", zValidator("param", lexemeIdParamSchema), dictionaryController.getLexeme);

export default router;
