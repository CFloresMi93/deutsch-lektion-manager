// Structured outputs of the mini chat prompts (specs/minichat.md): a
// translation with the breakdown of the German sentence, or a short grammar
// explanation in Spanish with an optional example.
import { z } from "zod";
import { POS_VALUES } from "../validate/lexeme";

export const CHAT_LANGUAGES = ["es", "de"] as const;

/** Longest explanation, in words. */
export const MAX_EXPLAIN_WORDS = 120;

const text = () => z.string().trim().min(1);

export const ChatTranslateOutputSchema = z.object({
  sourceLanguage: z.enum(CHAT_LANGUAGES).describe("language of the user's sentence"),
  translation: text().describe("natural, correct translation into the other language"),
  breakdown: z
    .array(
      z.object({
        surface: text().describe("the word exactly as it appears in the German sentence"),
        lemma: text().describe("dictionary form"),
        pos: z.enum(POS_VALUES),
      }),
    )
    .min(1)
    .describe("every word of the German sentence, in order"),
  note: text().nullable().describe("one useful sentence in Spanish, or null"),
});

export const ChatExplainOutputSchema = z.object({
  answer: text().describe(`answer in Spanish, at most ${MAX_EXPLAIN_WORDS} words`),
  example: z
    .object({ de: text(), es: text() })
    .nullable()
    .describe("a German example and its Spanish translation, or null"),
});

export type ChatTranslateOutput = z.infer<typeof ChatTranslateOutputSchema>;
export type ChatExplainOutput = z.infer<typeof ChatExplainOutputSchema>;

/** Words of a text (whitespace-separated). */
export const wordCount = (value: string) => value.split(/\s+/u).filter(Boolean).length;
