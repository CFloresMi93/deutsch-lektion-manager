import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import type { lexemeIdParamSchema } from "../validators/dictionary.validator";
import type { overrideAiSchema, overrideSchema } from "../validators/overrides.validator";
import { overridesService } from "../services/overrides.service";

class OverridesController {
  async save(c: AppContext<{ param: typeof lexemeIdParamSchema; json: typeof overrideSchema }>) {
    const { id } = c.req.valid("param");
    const input = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      const lexeme = await overridesService.save(userId, id, input);
      return c.json({ message: "Override saved", data: lexeme }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Override cannot be saved");
    }
  }

  async rework(c: AppContext<{ param: typeof lexemeIdParamSchema; json: typeof overrideAiSchema }>) {
    const { id } = c.req.valid("param");
    const input = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      const lexeme = await overridesService.rework(userId, id, input);
      return c.json({ message: "Override saved", data: lexeme }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Override cannot be saved");
    }
  }

  async remove(c: AppContext<{ param: typeof lexemeIdParamSchema }>) {
    const { id } = c.req.valid("param");
    const { userId } = c.get("auth");

    try {
      const lexeme = await overridesService.remove(userId, id);
      return c.json({ message: "Override removed", data: lexeme }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Override cannot be removed");
    }
  }
}

export const overridesController = new OverridesController();
