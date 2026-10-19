import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import type { statusQuerySchema } from "../validators/status.validator";
import { statusService } from "../services/status.service";

class StatusController {
  async get(c: AppContext<{ query: typeof statusQuerySchema }>) {
    const { verbose } = c.req.valid("query");

    try {
      const status = await statusService.check(verbose);
      return c.json(
        { message: "Backend is running", data: status },
        HTTP_STATUS.OK,
      );
    } catch (error) {
      return handleControllerError(c, error, "Backend status cannot be checked");
    }
  }
}

export const statusController = new StatusController();
