import { z } from "zod";
import { uuidListQuery } from "./common";

export const SENTENCES_MAX_COLLECTIONS = 20;

// GET /sentences?collectionIds=<uuid>,<uuid>…: 1–20 collection ids
export const sentencesQuerySchema = z.object({
  collectionIds: uuidListQuery(SENTENCES_MAX_COLLECTIONS),
});
