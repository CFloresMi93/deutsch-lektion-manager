import { z } from "zod";

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 60;

// GET /words/search?q=: 2–60 characters after trimming
export const searchQuerySchema = z.object({
  q: z.string().trim().min(SEARCH_MIN_LENGTH).max(SEARCH_MAX_LENGTH),
});

export const lexemeIdParamSchema = z.object({
  id: z.uuid(),
});
