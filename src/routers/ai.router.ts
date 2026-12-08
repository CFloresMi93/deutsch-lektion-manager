import { Hono } from "hono";
import { aiController } from "../controllers/ai.controller";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

router.use(authGuard);

router.get("/quota", aiController.quota);

export default router;
