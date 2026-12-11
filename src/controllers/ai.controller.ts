import { HTTP_STATUS } from "../lib/appError";
import { handleControllerError } from "../lib/controllerError";
import type { AppContext } from "../lib/appContext";
import { aiQuota } from "../ai/quota";
import { aiJobsService } from "../services/ai-jobs.service";
import { chatService } from "../services/chat.service";
import { reviewService } from "../services/review.service";
import type { aiChatSchema, aiCollectionSchema, aiExpandSchema, aiJobIdParamSchema, aiReviewSchema } from "../validators/ai.validator";
import type { collectionIdParamSchema } from "../validators/collections.validator";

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

  async createCollection(c: AppContext<{ json: typeof aiCollectionSchema }>) {
    const input = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      const accepted = await aiJobsService.requestCollection(userId, input);
      return c.json({ message: "Job queued", data: accepted }, HTTP_STATUS.ACCEPTED);
    } catch (error) {
      return handleControllerError(c, error, "Collection cannot be requested");
    }
  }

  async expandCollection(c: AppContext<{ param: typeof collectionIdParamSchema; json: typeof aiExpandSchema }>) {
    const { id } = c.req.valid("param");
    const input = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      const accepted = await aiJobsService.requestExpand(userId, id, input);
      return c.json({ message: "Job queued", data: accepted }, HTTP_STATUS.ACCEPTED);
    } catch (error) {
      return handleControllerError(c, error, "Collection cannot be expanded");
    }
  }

  async review(c: AppContext<{ json: typeof aiReviewSchema }>) {
    const { sentenceId, answer } = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      const review = await reviewService.review(userId, sentenceId, answer);
      return c.json({ message: "Review", data: review }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Answer cannot be reviewed");
    }
  }

  async chat(c: AppContext<{ json: typeof aiChatSchema }>) {
    const input = c.req.valid("json");
    const { userId } = c.get("auth");

    try {
      const answer = await chatService.ask(userId, input);
      return c.json({ message: "Answer", data: answer }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Chat cannot answer");
    }
  }

  async getJob(c: AppContext<{ param: typeof aiJobIdParamSchema }>) {
    const { id } = c.req.valid("param");
    const { userId } = c.get("auth");

    try {
      const job = await aiJobsService.get(userId, id);
      return c.json({ message: "Job", data: job }, HTTP_STATUS.OK);
    } catch (error) {
      return handleControllerError(c, error, "Job cannot be read");
    }
  }
}

export const aiController = new AiController();
