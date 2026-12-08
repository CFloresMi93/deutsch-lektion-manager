import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { collectionsController } from "../controllers/collections.controller";
import {
  addItemsSchema,
  collectionIdParamSchema,
  collectionItemParamSchema,
  collectionItemsQuerySchema,
  communityQuerySchema,
  createCollectionSchema,
  updateCollectionSchema,
} from "../validators/collections.validator";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

router.use(authGuard);

router.post("/", zValidator("json", createCollectionSchema), collectionsController.insert);

router.get("/", collectionsController.getMine);

router.get(
  "/community",
  zValidator("query", communityQuerySchema),
  collectionsController.getCommunity,
);

router.get(
  "/items",
  zValidator("query", collectionItemsQuerySchema),
  collectionsController.getItems,
);

router.post(
  "/:id/items",
  zValidator("param", collectionIdParamSchema),
  zValidator("json", addItemsSchema),
  collectionsController.addItems,
);

router.delete(
  "/:id/items/:senseId",
  zValidator("param", collectionItemParamSchema),
  collectionsController.removeItem,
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
  "/:id",
  zValidator("param", collectionIdParamSchema),
  collectionsController.deleteById,
);

export default router;
