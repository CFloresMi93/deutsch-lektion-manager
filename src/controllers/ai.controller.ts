import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import { aiQuota } from "../ai/quota";

class AiController {
  async quota(c: AppContext<{}>) {
    const { userId } = c.get("auth");

    try {
      const quota = await aiQuota.summary(userId);
      return c.json({ message: "Quota", data: quota }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Quota cannot be read");
    }
  }
}

export const aiController = new AiController();
