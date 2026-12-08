import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { dictionaryController } from "../controllers/dictionary.controller";
import { enrichSchema, searchQuerySchema } from "../validators/dictionary.validator";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

router.use(authGuard);

router.get("/search", zValidator("query", searchQuerySchema), dictionaryController.search);
router.post("/enrich", zValidator("json", enrichSchema), dictionaryController.enrich);

export default router;
