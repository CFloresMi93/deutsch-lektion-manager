import { z } from "zod";
import { lexemeAdjectiveSchema, lexemeNounSchema, lexemeVerbSchema } from "../contract/schemas";

/**
 * PUT /lexemes/:id/override (specs/api-v2.md): each grammar object with only
 * the fields that change, and per sense `translations` and `note`. Objects are
 * strict, so `lemma`, `pos` or a sense's `reflexive`/`preposition` answer 400
 * (AC-CORR-07). `null` or an absent field leaves the value as it is; a note
 * can be removed with an empty string. Content rules (no «/», no article in
 * the plural...) are the enrichment validation's, run on the merged result.
 */
export const overrideSchema = z.strictObject({
  noun: lexemeNounSchema.partial().nullable().optional(),
  verb: lexemeVerbSchema.partial().nullable().optional(),
  adjective: lexemeAdjectiveSchema.partial().nullable().optional(),
  senses: z
    .array(
      z.strictObject({
        id: z.uuid(),
        translations: z.array(z.string()).nullable().optional(),
        note: z.string().nullable().optional(),
      }),
    )
    .nullable()
    .optional(),
});

export type OverrideInput = z.output<typeof overrideSchema>;

/** POST /lexemes/:id/override/ai: what the user is missing or thinks is wrong. */
export const overrideAiSchema = z.strictObject({
  comment: z.string().trim().max(200).nullable().optional(),
});

export type OverrideAiInput = z.output<typeof overrideAiSchema>;
