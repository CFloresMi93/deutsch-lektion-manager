import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import type { enrichSchema, lexemeIdParamSchema, searchQuerySchema } from "../validators/dictionary.validator";
import { dictionaryService } from "../services/dictionary.service";
import { enrichService } from "../services/enrich.service";

class DictionaryController {
  async search(c: AppContext<{ query: typeof searchQuerySchema }>) {
    const { q } = c.req.valid("query");
    const { userId } = c.get("auth");

    try {
      const lexemes = await dictionaryService.search(userId, q);
      return c.json({ message: "Words found", data: { lexemes } }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Words cannot be searched");
    }
  }

  async enrich(c: AppContext<{ json: typeof enrichSchema }>) {
    const { word, context } = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      const result = await enrichService.enrich(userId, word, context);
      return c.json({ message: "Words found", data: result }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Word cannot be enriched");
    }
  }

  async getLexeme(c: AppContext<{ param: typeof lexemeIdParamSchema }>) {
    const { id } = c.req.valid("param");
    const { userId } = c.get("auth");

    try {
      const lexeme = await dictionaryService.getLexeme(userId, id);
      return c.json({ message: "Lexeme found", data: lexeme }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Lexeme not found");
    }
  }
}

export const dictionaryController = new DictionaryController();
