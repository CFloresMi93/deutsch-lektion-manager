import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import { sentencesService } from "../services/sentences.service";
import type { sentencesQuerySchema } from "../validators/sentences.validator";

class SentencesController {
  async forCollections(c: AppContext<{ query: typeof sentencesQuerySchema }>) {
    const { collectionIds } = c.req.valid("query");

    try {
      const data = await sentencesService.forCollections(collectionIds);
      return c.json({ message: "Sentences", data }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Sentences cannot be retrieved");
    }
  }
}

export const sentencesController = new SentencesController();
