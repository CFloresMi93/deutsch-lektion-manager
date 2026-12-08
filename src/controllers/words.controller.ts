import { HTTP_STATUS } from "../lib/appError";
import type { AppContext } from "../lib/appContext";
import type { wordSearchQuerySchema } from "../validators/words.validator";
import { wordsService } from "../services/words.service";

class WordsController {
  async search(c: AppContext<{ query: typeof wordSearchQuerySchema }>) {
    const { q, limit } = c.req.valid("query");
    const results = await wordsService.getWordOrMeaning(q, limit);

    return c.json(
      { message: "Search results retrieved successfully", data: results },
      HTTP_STATUS.OK,
    );
  }
}

export const wordsController = new WordsController();
