import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import type { WordInputSchema } from "../validators/ai.validators";
import { wordEnrichmentService } from "../services/word-enrichment.service";

class WordEnrichmentController {
  async enrich(c: AppContext<{ json: typeof WordInputSchema }>) {
    const input = c.req.valid("json");

    try {
      const result = await wordEnrichmentService.enrichWordOrGetFromDb(input);
      return c.json(
        { message: "Word resolved successfully", data: result },
        HTTP_STATUS.OK,
      );
    } catch (error) {
      return handleControllerError(c, error, "Word cannot be resolved");
    }
  }
}

export const wordEnrichmentController = new WordEnrichmentController();
