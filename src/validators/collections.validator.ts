import { z } from "zod";

export const createCollectionSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(255).optional(),
});

// Partial update: `description` accepts null to clear it
export const updateCollectionSchema = z
  .object({
    name: z.string().min(1).max(255).optional(),
    description: z.string().max(255).nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: "At least one field ('name' or 'description') must be provided",
  });

export const collectionIdParamSchema = z.object({
  id: z.uuid(),
});

export const COMMUNITY_DEFAULT_LIMIT = 20;
export const COMMUNITY_MAX_LIMIT = 50;

// GET /collections/community: `q` is trimmed (blank = no filter), paging by limit/offset
export const communityQuerySchema = z.object({
  q: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(COMMUNITY_MAX_LIMIT).default(COMMUNITY_DEFAULT_LIMIT),
  offset: z.coerce.number().int().min(0).default(0),
});

export const COLLECTION_ITEMS_MAX_IDS = 50;
export const ADD_ITEMS_MAX_SENSES = 100;

// GET /collections/items?ids=<uuid>,<uuid>…: 1–50 collection ids, duplicates dropped (order kept)
export const collectionItemsQuerySchema = z.object({
  ids: z
    .string()
    .transform((value) => value.split(",").map((id) => id.trim()).filter(Boolean))
    .pipe(z.array(z.uuid()).min(1).max(COLLECTION_ITEMS_MAX_IDS))
    .transform((ids) => [...new Set(ids)]),
});

// POST /collections/:id/items: 1–100 sense ids, duplicates dropped (order kept)
export const addItemsSchema = z.object({
  senseIds: z
    .array(z.uuid())
    .min(1)
    .max(ADD_ITEMS_MAX_SENSES)
    .transform((ids) => [...new Set(ids)]),
});

export const collectionItemParamSchema = z.object({
  id: z.uuid(),
  senseId: z.uuid(),
});
