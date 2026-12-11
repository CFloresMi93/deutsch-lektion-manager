// Structured output of the collection prompt (specs/colecciones-ia.md): a title,
// a description and the entries, each with the shape of an enrichment entry so
// the same validation and saving apply. The expand prompt returns the same entries.
import { z } from "zod";
import { EnrichEntrySchema } from "./enrich";

export const COLLECTION_TITLE_MAX = 60;
export const COLLECTION_DESCRIPTION_MAX = 160;

/** The entries of a collection answer (also used to expand a collection). */
export const CollectionEntriesSchema = z
  .array(EnrichEntrySchema)
  .describe("One entry per lexeme, each with exactly one sense, most useful first");

export type CollectionEntry = z.infer<typeof EnrichEntrySchema>;

export const CollectionOutputSchema = z.object({
  title: z.string().describe(`Spanish collection title, at most ${COLLECTION_TITLE_MAX} characters`),
  description: z.string().describe(`Spanish description, at most ${COLLECTION_DESCRIPTION_MAX} characters`),
  entries: CollectionEntriesSchema,
});

export type CollectionOutput = z.infer<typeof CollectionOutputSchema>;

/** Structured output of the expand prompt (specs/colecciones-ia-ampliar.md): only new entries. */
export const ExpandOutputSchema = z.object({ entries: CollectionEntriesSchema });

export type ExpandOutput = z.infer<typeof ExpandOutputSchema>;
