import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { aiController } from "../controllers/ai.controller";
import { authGuard } from "../middlewares/auth.middleware";
import { aiChatSchema, aiCollectionSchema, aiExpandSchema, aiJobIdParamSchema, aiReviewSchema } from "../validators/ai.validator";
import { collectionIdParamSchema } from "../validators/collections.validator";

const router = new Hono();

router.use(authGuard);

router.get("/quota", aiController.quota);
router.post("/collections", zValidator("json", aiCollectionSchema), aiController.createCollection);
router.post(
  "/collections/:id/expand",
  zValidator("param", collectionIdParamSchema),
  zValidator("json", aiExpandSchema),
  aiController.expandCollection,
);
router.post("/review", zValidator("json", aiReviewSchema), aiController.review);
router.post("/chat", zValidator("json", aiChatSchema), aiController.chat);
router.get("/jobs/:id", zValidator("param", aiJobIdParamSchema), aiController.getJob);

export default router;
