// GET /sentences (specs/frases.md): the sentences of the senses of some
// collections, each served once more; senses still lacking sentences are listed
// in `preparing` and queued again, worn sentences are queued for replacement.
// Also registers the maintenance cleanup of sentences no collection uses.
import { SENTENCE_ROTATE_AFTER, SENTENCES_MIN } from "../ai/config";
import { maintenance } from "../ai/maintenance";
import { runInTransaction } from "../lib/client";
import { sentenceBank, type StoredSentence } from "./sentence-bank";
import { enqueueRotation, enqueueSentences } from "./sentences-job";

export interface SentencesForCollections {
  sentences: StoredSentence[];
  preparing: string[];
}

class SentencesService {
  /** Any authenticated user can read any collection; unknown ids are ignored. No AI call, no quota. */
  async forCollections(collectionIds: readonly string[]): Promise<SentencesForCollections> {
    return await runInTransaction(async () => {
      const senseIds = await sentenceBank.collectionSenseIds(collectionIds);
      const found = await sentenceBank.findBySenses(senseIds);
      const served = await sentenceBank.markServed(found.map((sentence) => sentence.id));

      const counts = await sentenceBank.countBySense(senseIds);
      const preparing = senseIds.filter((id) => (counts.get(id) ?? 0) < SENTENCES_MIN);
      // Jobs commit with this transaction; both skip what a pending job already has
      await enqueueSentences(preparing);
      await enqueueRotation(found.filter((sentence) => (served.get(sentence.id) ?? 0) > SENTENCE_ROTATE_AFTER).map((s) => s.id));

      const sentences = found.map(({ servedCount: _served, ...sentence }) => sentence);
      return { sentences, preparing };
    });
  }
}

export const sentencesService = new SentencesService();

maintenance.registerCleanup("orphanSentences", () => sentenceBank.removeOrphans());
