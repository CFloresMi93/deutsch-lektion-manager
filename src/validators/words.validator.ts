import { z } from "zod";

const nounDataSchema = z.object({
  gender: z.enum(["r", "e", "s"]),
  plural: z.string().min(1),
  isNDeclension: z.boolean(),
});

const verbDataSchema = z.object({
  verbType: z.enum(["regular", "irregular", "modal"]),
  isSeparable: z.boolean().optional(),
  prefix: z.string().nullable().optional(),
  present3sg: z.string().min(1),
  preterite3sg: z.string().min(1),
  perfectParticiple: z.string().min(1),
  auxiliary: z.enum(["haben", "sein", "both"]),
  reflexive: z.boolean().optional(),
});

const adjectiveDataSchema = z.object({
  comparative: z.string().nullable(),
  superlative: z.string().nullable(),
  isIrregular: z.boolean(),
});

const prepositionDataSchema = z.object({
  governedCase: z.enum(["accusative", "dative", "genitive", "two-way"]),
});

const conjunctionDataSchema = z.object({
  effectOnSyntax: z.enum(["position_0", "position_1", "position_2"]),
});

const baseWordFields = {
  word: z.string().min(1).max(255),
  meanings: z.array(z.string().min(1)).min(1),
};

export const createWordSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("noun"),
    ...baseWordFields,
    data: nounDataSchema,
  }),
  z.object({
    type: z.literal("verb"),
    ...baseWordFields,
    data: verbDataSchema,
  }),
  z.object({
    type: z.literal("adjective"),
    ...baseWordFields,
    data: adjectiveDataSchema,
  }),
  z.object({
    type: z.literal("preposition"),
    ...baseWordFields,
    data: prepositionDataSchema,
  }),
  z.object({
    type: z.literal("conjunction"),
    ...baseWordFields,
    data: conjunctionDataSchema,
  }),
  z.object({
    type: z.enum([
      "adverb",
      "prefix",
      "pronoun",
      "article",
      "phrase",
      "unknown",
    ]),
    ...baseWordFields,
    data: z.null().optional(),
  }),
]);

export const insertWordsSchema = z.array(createWordSchema).min(1);

export const wordIdsQuerySchema = z.object({
  ids: z.string().min(1, "The 'ids' query parameter is required")
    .transform((val) => val.split(",").map((id) => id.trim()))
    .pipe(
      z.array(z.string().uuid("Each item must be a valid UUID"))
        .min(1, "At least one ID must be provided")
    ),
});

export const wordSearchQuerySchema = z.object({
  q: z.string().min(1),
  limit: z.coerce.number().int().positive().max(50).optional(),
});

export const wordExactQuerySchema = z.object({
  word: z.string().min(1),
});

export const getByCollectionIdsSchema = z.object({
  ids: z.string().min(1, "The 'ids' query parameter is required")
    .transform((val) => val.split(",").map((id) => id.trim()))
    .pipe(
      z.array(z.string().uuid("Each item must be a valid UUID"))
        .min(1, "At least one ID must be provided")
    ),
});
