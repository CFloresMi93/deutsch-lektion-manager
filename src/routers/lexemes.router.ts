import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { dictionaryController } from "../controllers/dictionary.controller";
import { overridesController } from "../controllers/overrides.controller";
import { lexemeIdParamSchema } from "../validators/dictionary.validator";
import { overrideAiSchema, overrideSchema } from "../validators/overrides.validator";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

router.use(authGuard);

router.get("/:id", zValidator("param", lexemeIdParamSchema), dictionaryController.getLexeme);
router.put(
  "/:id/override",
  zValidator("param", lexemeIdParamSchema),
  zValidator("json", overrideSchema),
  overridesController.save,
);
router.post(
  "/:id/override/ai",
  zValidator("param", lexemeIdParamSchema),
  zValidator("json", overrideAiSchema),
  overridesController.rework,
);
router.delete("/:id/override", zValidator("param", lexemeIdParamSchema), overridesController.remove);

export default router;
