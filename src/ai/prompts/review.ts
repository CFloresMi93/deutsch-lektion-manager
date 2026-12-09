// Review prompt (specs/frases.md «POST /ai/review»): is the learner's German
// answer a correct translation of the Spanish sentence with the same meaning?
import type { GenerateRequest } from "../client";
import { MAX_REVIEW_EXPLANATION } from "../schemas/review";

export interface ReviewPromptInput {
  /** Spanish sentence the learner translated. */
  es: string;
  /** German translations already accepted for it. */
  accepted: readonly string[];
  /** The learner's German answer. */
  answer: string;
}

const ROLE = "You are a German teacher checking translations written by Spanish-speaking learners.";

const TASK = `TASK
Decide whether "answer" is a correct German translation of the Spanish sentence "es" with the same meaning.
- "accepted" lists translations already known to be correct; the answer does not need to match any of them.
- Accept other correct word orders, synonyms and equivalent tenses that keep the meaning. Reject grammar mistakes (case, gender, conjugation, word order, spelling) and changes of meaning.
- Ignore capitalization of the first letter and the final punctuation.
- "explanation": one sentence in Spanish, at most ${MAX_REVIEW_EXPLANATION} characters, starting with "Correcta:" or "Incorrecta:" and saying why.`;

export const REVIEW_SYSTEM_INSTRUCTION = [ROLE, TASK].join("\n\n");

export function buildReviewRequest({ es, accepted, answer }: ReviewPromptInput): GenerateRequest {
  return {
    contents: JSON.stringify({ es, accepted, answer }),
    config: { systemInstruction: REVIEW_SYSTEM_INSTRUCTION, temperature: 0 },
  };
}
