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

export const ENRICH_WORD_MAX_LENGTH = 60;
export const ENRICH_CONTEXT_MAX_LENGTH = 200;

// POST /words/enrich: the word (1–60 after trimming) and an optional context
export const enrichSchema = z.object({
  word: z.string().trim().min(1).max(ENRICH_WORD_MAX_LENGTH),
  context: z.string().trim().max(ENRICH_CONTEXT_MAX_LENGTH).nullable().default(null),
});
