import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { collectionsController } from "../controllers/collections.controller";
import {
  associateWordsSchema,
  collectionIdParamSchema,
  collectionNameQuerySchema,
  communityQuerySchema,
  createCollectionSchema,
  eraseWordFromCollectionSchema,
  updateCollectionSchema,
} from "../validators/collections.validator";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

router.use(authGuard);

router.post("/", zValidator("json", createCollectionSchema), collectionsController.insert);

router.get("/", collectionsController.getMine);

router.get(
  "/search",
  zValidator("query", collectionNameQuerySchema),
  collectionsController.getByName,
);

router.get(
  "/community",
  zValidator("query", communityQuerySchema),
  collectionsController.getCommunity,
);

router.post(
  "/:id/words",
  zValidator("param", collectionIdParamSchema),
  zValidator("json", associateWordsSchema),
  collectionsController.associateWords,
);

router.post(
  "/:id/save",
  zValidator("param", collectionIdParamSchema),
  collectionsController.saveCollection,
);

router.delete(
  "/:id/save",
  zValidator("param", collectionIdParamSchema),
  collectionsController.unsaveCollection,
);

// Dynamic single-segment routes last, so they don't shadow the static ones above
router.get(
  "/:id",
  zValidator("param", collectionIdParamSchema),
  collectionsController.getById,
);

router.patch(
  "/:id",
  zValidator("param", collectionIdParamSchema),
  zValidator("json", updateCollectionSchema),
  collectionsController.updateById,
);

router.delete(
  "/erase-word",
  zValidator("json", eraseWordFromCollectionSchema),
  collectionsController.eraseWordFromCollection
)

router.delete(
  "/:id",
  zValidator("param", collectionIdParamSchema),
  collectionsController.deleteById,
);

export default router;
