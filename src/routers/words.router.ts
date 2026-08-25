import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { wordsController } from "../controllers/words.controller";
import {
  getByCollectionIdsSchema,
  insertWordsSchema,
  wordExactQuerySchema,
  wordIdsQuerySchema,
  wordSearchQuerySchema,
} from "../validators/words.validator";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

router.use(authGuard);

router.post("/", zValidator("json", insertWordsSchema), wordsController.insert);

router.post("/raw", zValidator("json", insertWordsSchema), wordsController.insertRaw);

router.get("/by-ids", zValidator("query", wordIdsQuerySchema), wordsController.getByIds);

router.get("/search", zValidator("query", wordSearchQuerySchema), wordsController.search);

router.get("/exact", zValidator("query", wordExactQuerySchema), wordsController.getExact);

router.get("/by-collections", zValidator("query", getByCollectionIdsSchema), wordsController.getByCollectionIds);

export default router;
