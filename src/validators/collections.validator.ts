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

export const collectionNameQuerySchema = z.object({
  name: z.string().min(1),
});

export const associateWordsSchema = z.object({
  wordId: z.union([z.uuid(), z.array(z.uuid()).min(1)]),
});

export const eraseWordFromCollectionSchema = z.object({
  collectionId: z.uuid(),
  wordId: z.uuid()
})