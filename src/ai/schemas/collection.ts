// Structured output of the collection prompt (specs/colecciones-ia.md): a title,
// a description and the entries, each with the shape of an enrichment entry so
// the same validation and saving apply.
import { z } from "zod";
import { EnrichEntrySchema } from "./enrich";

export const COLLECTION_TITLE_MAX = 60;
export const COLLECTION_DESCRIPTION_MAX = 160;

export const CollectionOutputSchema = z.object({
  title: z.string().describe(`Spanish collection title, at most ${COLLECTION_TITLE_MAX} characters`),
  description: z.string().describe(`Spanish description, at most ${COLLECTION_DESCRIPTION_MAX} characters`),
  entries: z.array(EnrichEntrySchema).describe("One entry per lexeme, each with exactly one sense, most useful first"),
});

export type CollectionOutput = z.infer<typeof CollectionOutputSchema>;
