import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import type { WordInputSchema } from "../validators/ai.validators";
import { aiService } from "../services/ai.service";

class AiController {
  async enrichWord(c: AppContext<{ json: typeof WordInputSchema }>) {
    const input = c.req.valid("json");

    try {
      const result = await aiService.enrichWord(input);
      return c.json(
        { message: "Word enriched successfully", data: result },
        HTTP_STATUS.OK,
      );
    } catch (error) {
      return handleControllerError(c, error, "Word cannot be enriched");
    }
  }
}

export const aiController = new AiController();
