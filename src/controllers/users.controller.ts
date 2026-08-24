import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import type {
  createUserSchema,
  loginSchema,
  updateUserSchema,
} from "../validators/users.validator";
import { userService } from "../services/users.service";
import { powService } from "../services/pow.service";

class UsersController {
  async challenge(c: AppContext<{}>) {
    const challenge = powService.generateChallenge();
    return c.json({ message: "Challenge issued", data: challenge }, HTTP_STATUS.OK);
  }

  async register(c: AppContext<{ json: typeof createUserSchema }>) {
    const { nonce, n, ...data } = c.req.valid("json");

    try {
      powService.verify(nonce, n);

      const { user, apiKey } = await userService.insert(data);
      const { password, ...safeUser } = user;
      return c.json(
        { message: "User registered successfully", data: { user: safeUser, apiKey } },
        HTTP_STATUS.CREATED,
      );
    } catch (error) {
      return handleControllerError(c, error, "User cannot be registered");
    }
  }

  async login(c: AppContext<{ json: typeof loginSchema }>) {
    const { email, password } = c.req.valid("json");

    try {
      const { user, apiKey } = await userService.login(email, password);
      const { password: _password, ...safeUser } = user;
      return c.json(
        {
          message: "Login successful",
          data: {
            user: safeUser,
            apiKey,
          },
        },
        HTTP_STATUS.OK,
      );
    } catch (error) {
      return handleControllerError(c, error, "Login failed");
    }
  }

  async updateMe(c: AppContext<{ json: typeof updateUserSchema }>) {
    const data = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      const updated = await userService.update(userId, data);
      const { password, ...safeUser } = updated;
      return c.json(
        { message: "User updated successfully", data: safeUser },
        HTTP_STATUS.OK,
      );
    } catch (error) {
      return handleControllerError(c, error, "User cannot be updated");
    }
  }
}

export const usersController = new UsersController();
