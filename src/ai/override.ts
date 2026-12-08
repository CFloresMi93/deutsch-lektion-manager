// AI function of POST /lexemes/:id/override/ai (specs/correcciones.md): the
// enrichment prompt and output for one lexeme, the user's current version and
// comment; spends `rework`, never cached (the answer depends on the user's patch).
import { searchKey } from "../lib/text";
import { defineAiFunction } from "./functions";
import { buildOverrideAiRequest } from "./prompts/enrich";
import { EnrichOutputSchema, toLexemeDraft, type EnrichOutput } from "./schemas/enrich";
import { validateLexeme, type LexemeDraft, type LexemeValidation, type ValidationContext } from "./validate/lexeme";

export interface OverrideAiInput {
  /** The lexeme as the user sees it (their patch and private senses applied). */
  current: LexemeDraft;
  comment: string | null;
  context: ValidationContext;
}

/** The answered entry for the current lexeme (same lemma and pos), validated like an enrichment. */
export function reworkedLexeme(output: EnrichOutput, { current, context }: OverrideAiInput): LexemeValidation {
  const entry = output.entries.find(
    (candidate) => candidate.pos === current.pos && searchKey(candidate.lemma) === searchKey(current.lemma),
  );
  if (!entry) return { ok: false, errors: [`no entry for ${current.lemma} (${current.pos})`] };
  return validateLexeme(toLexemeDraft(entry), context);
}

export const overrideAiFunction = defineAiFunction<OverrideAiInput, EnrichOutput>({
  fn: "corrections",
  quota: "rework",
  output: EnrichOutputSchema,
  request: ({ current, comment }) => buildOverrideAiRequest(current, comment),
  check: (output, input) => {
    const result = reworkedLexeme(output, input);
    return result.ok ? [] : result.errors;
  },
});
