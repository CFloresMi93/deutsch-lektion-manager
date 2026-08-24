import { z } from "zod";

export const createCollectionSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(255).optional(),
});

export const collectionIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const collectionNameQuerySchema = z.object({
  name: z.string().min(1),
});

export const associateWordsSchema = z.object({
  wordId: z.union([z.string().uuid(), z.array(z.string().uuid()).min(1)]),
});
