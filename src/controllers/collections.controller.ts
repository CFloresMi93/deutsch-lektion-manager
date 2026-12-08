import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import type {
  addItemsSchema,
  collectionIdParamSchema,
  collectionItemParamSchema,
  collectionItemsQuerySchema,
  communityQuerySchema,
  createCollectionSchema,
  updateCollectionSchema,
} from "../validators/collections.validator";
import { collectionsService } from "../services/collections.service";

class CollectionsController {
  async insert(c: AppContext<{ json: typeof createCollectionSchema }>) {
    const data = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      const row = await collectionsService.insert({ ...data, userId });
      const collection = await collectionsService.getById(userId, row.id);
      return c.json(
        { message: "Collection created successfully", data: collection },
        HTTP_STATUS.CREATED,
      );
    } catch (error) {
      return handleControllerError(c, error, "Collection cannot be created");
    }
  }

  async getById(c: AppContext<{ param: typeof collectionIdParamSchema }>) {
    const { id } = c.req.valid("param");
    const { userId } = c.get("auth");

    try {
      const collection = await collectionsService.getById(userId, id);
      return c.json(
        { message: "Collection found", data: collection },
        HTTP_STATUS.OK,
      );
    } catch (error) {
      return handleControllerError(c, error, "Collection not found");
    }
  }

  async getItems(c: AppContext<{ query: typeof collectionItemsQuerySchema }>) {
    const { ids } = c.req.valid("query");
    const { userId } = c.get("auth");

    try {
      const items = await collectionsService.getItems(userId, ids);
      return c.json({ message: "Items found", data: { items } }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Items cannot be retrieved");
    }
  }

  async addItems(
    c: AppContext<{ param: typeof collectionIdParamSchema; json: typeof addItemsSchema }>,
  ) {
    const { id } = c.req.valid("param");
    const { senseIds } = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      const items = await collectionsService.addItems(userId, id, senseIds);
      return c.json({ message: "Items added", data: { items } }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Items cannot be added");
    }
  }

  async removeItem(c: AppContext<{ param: typeof collectionItemParamSchema }>) {
    const { id, senseId } = c.req.valid("param");
    const { userId } = c.get("auth");

    try {
      const result = await collectionsService.removeItem(userId, id, senseId);
      return c.json({ message: "Item removed", data: result }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Item cannot be removed");
    }
  }

  async getMine(c: AppContext<{}>) {
    const { userId } = c.get("auth");
    const collections = await collectionsService.getByUserId(userId);

    return c.json(
      { message: "Collections retrieved successfully", data: collections },
      HTTP_STATUS.OK,
    );
  }

  async getCommunity(c: AppContext<{ query: typeof communityQuerySchema }>) {
    const query = c.req.valid("query");
    const { userId } = c.get("auth");
    const page = await collectionsService.getCommunity(userId, query);

    return c.json(
      { message: "Community collections retrieved successfully", data: page },
      HTTP_STATUS.OK,
    );
  }

  async saveCollection(c: AppContext<{ param: typeof collectionIdParamSchema }>) {
    const { id } = c.req.valid("param");
    const { userId } = c.get("auth");

    try {
      const collection = await collectionsService.addToMyFavourites(userId, id);
      return c.json(
        { message: "Collection saved successfully", data: collection },
        HTTP_STATUS.OK,
      );
    } catch (error) {
      return handleControllerError(c, error, "Collection cannot be saved");
    }
  }

  async unsaveCollection(c: AppContext<{ param: typeof collectionIdParamSchema }>) {
    const { id } = c.req.valid("param");
    const { userId } = c.get("auth");

    try {
      const link = await collectionsService.removeFromMyFavourites(userId, id);
      return c.json(
        { message: "Saved collection removed successfully", data: link },
        HTTP_STATUS.OK,
      );
    } catch (error) {
      return handleControllerError(c, error, "Saved collection cannot be removed");
    }
  }

  async updateById(
    c: AppContext<{
      param: typeof collectionIdParamSchema;
      json: typeof updateCollectionSchema;
    }>,
  ) {
    const { id } = c.req.valid("param");
    const data = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      await collectionsService.updateById(userId, id, data);
      const collection = await collectionsService.getById(userId, id);
      return c.json(
        { message: "Collection updated successfully", data: collection },
        HTTP_STATUS.OK,
      );
    } catch (error) {
      return handleControllerError(c, error, "Collection cannot be updated");
    }
  }

  async deleteById(c: AppContext<{ param: typeof collectionIdParamSchema }>) {
    const { id } = c.req.valid("param");
    const { userId } = c.get("auth");

    try {
      const row = await collectionsService.deleteById(userId, id);
      return c.json(
        { message: "Collection deleted successfully", data: row },
        HTTP_STATUS.OK,
      );
    } catch (error) {
      return handleControllerError(c, error, "Collection cannot be deleted");
    }
  }
}

export const collectionsController = new CollectionsController();
