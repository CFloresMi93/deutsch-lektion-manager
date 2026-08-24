import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { usersController } from "../controllers/users.controller";
import {
  createUserSchema,
  loginSchema,
  updateUserSchema,
} from "../validators/users.validator";
import { authGuard } from "../middlewares/auth.middleware";

const router = new Hono();

//#region PUBLIC (no credentials yet)

router.post("/pow/challenge", usersController.challenge);

router.post("/register", zValidator("json", createUserSchema), usersController.register);

router.post("/login", zValidator("json", loginSchema), usersController.login);

//#endregion

//#region AUTHENTICATED

router.patch(
  "/me",
  authGuard,
  zValidator("json", updateUserSchema),
  usersController.updateMe,
);

//#endregion

export default router;
