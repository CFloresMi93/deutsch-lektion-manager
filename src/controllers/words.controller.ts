import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import type {
  getByCollectionIdsSchema,
  insertWordsSchema,
  wordExactQuerySchema,
  wordIdsQuerySchema,
  wordSearchQuerySchema,
} from "../validators/words.validator";
import { wordsService } from "../services/words.service";

class WordsController {
  async insert(c: AppContext<{ json: typeof insertWordsSchema }>) {
    const data = c.req.valid("json");

    try {
      const result = await wordsService.insert(data as any);
      return c.json(
        { message: "Words created successfully", data: result },
        HTTP_STATUS.CREATED,
      );
    } catch (error) {
      return handleControllerError(c, error, "Words cannot be created");
    }
  }

  async insertRaw(c: AppContext<{ json: typeof insertWordsSchema }>) {
    const data = c.req.valid("json");

    try {
      const rows = await wordsService.insertRaw(data as any);
      return c.json(
        { message: "Words created successfully", data: rows },
        HTTP_STATUS.CREATED,
      );
    } catch (error) {
      return handleControllerError(c, error, "Words cannot be created");
    }
  }

  async getByIds(c: AppContext<{ query: typeof wordIdsQuerySchema }>) {
    const { ids } = c.req.valid("query");
    const result = await wordsService.getCompleteWordsByIds(ids);

    return c.json(
      { message: "Words retrieved successfully", data: result },
      HTTP_STATUS.OK,
    );
  }

  async search(c: AppContext<{ query: typeof wordSearchQuerySchema }>) {
    const { q, limit } = c.req.valid("query");
    const results = await wordsService.getWordOrMeaning(q, limit);

    return c.json(
      { message: "Search results retrieved successfully", data: results },
      HTTP_STATUS.OK,
    );
  }

  async getExact(c: AppContext<{ query: typeof wordExactQuerySchema }>) {
    const { word } = c.req.valid("query");
    const result = await wordsService.getWordByExact(word);

    return c.json(
      { message: "Word retrieved successfully", data: result },
      HTTP_STATUS.OK,
    );
  }

  async getByCollectionIds(c: AppContext<{query: typeof getByCollectionIdsSchema}>) {
    const {ids} = c.req.valid("query")
    const result = await wordsService.getWordsByCollections(ids)

    return c.json(
      {message: "Word retrieved successfully", data: result},
      HTTP_STATUS.OK
    )
  }
}

export const wordsController = new WordsController();
