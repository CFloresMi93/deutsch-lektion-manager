import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { aiController } from "../controllers/ai.controller";
import { authGuard } from "../middlewares/auth.middleware";
import { aiCollectionSchema, aiJobIdParamSchema } from "../validators/ai.validator";

const router = new Hono();

router.use(authGuard);

router.get("/quota", aiController.quota);
router.post("/collections", zValidator("json", aiCollectionSchema), aiController.createCollection);
router.get("/jobs/:id", zValidator("param", aiJobIdParamSchema), aiController.getJob);

export default router;
