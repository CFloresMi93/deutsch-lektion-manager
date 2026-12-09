// POST /ai/review (specs/frases.md): checks a learner's German translation of a
// bank sentence. An answer equal to an accepted one needs no AI; otherwise the
// review AI function answers (global cache first, then `rework` quota) and a
// correct new answer joins `accepted` while there are fewer than MAX_ACCEPTED.
import { runAiFunction } from "../ai/functions";
import { reviewAiFunction } from "../ai/review";
import { MAX_ACCEPTED, sameAnswer } from "../ai/validate/sentence";
import { AppError, HTTP_STATUS } from "../lib/appError";
import { sentenceBank } from "./sentence-bank";

/** Explanation of an answer that matches an accepted one (shown to the learner, Spanish). */
export const ACCEPTED_EXPLANATION = "Correcta: coincide con una respuesta aceptada.";

export interface ReviewResult {
  correct: boolean;
  explanation: string;
  added: boolean;
  cached: boolean;
}

class SentenceNotFoundError extends AppError {
  constructor() {
    super("Sentence not found", HTTP_STATUS.NOT_FOUND, "NOT_FOUND");
  }
}

class ReviewService {
  async review(userId: string, sentenceId: string, answer: string): Promise<ReviewResult> {
    const sentence = await sentenceBank.findForReview(sentenceId);
    if (!sentence) throw new SentenceNotFoundError();

    if (sentence.accepted.some((accepted) => sameAnswer(accepted, answer))) {
      return { correct: true, explanation: ACCEPTED_EXPLANATION, added: false, cached: false };
    }

    const { value, cached } = await runAiFunction(
      reviewAiFunction,
      { sentenceId, es: sentence.es, accepted: sentence.accepted, answer },
      userId,
    );
    const added =
      value.correct && sentence.accepted.length < MAX_ACCEPTED
        ? await sentenceBank.addAccepted(sentenceId, answer, MAX_ACCEPTED)
        : false;
    return { correct: value.correct, explanation: value.explanation, added, cached };
  }
}

export const reviewService = new ReviewService();
