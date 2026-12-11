// Handler of the `expand` job (specs/colecciones-ia-ampliar.md "Trabajo expand"):
// one AI call that knows the collection's title, description and lemmas, each
// entry validated alone (no retry), saved without duplicates, senses already in
// this or another own collection removed, the first `size` added to it.
// Idempotent: the result is stored in the same transaction that adds the senses.
import { EXPAND_MAX_LEMMAS } from "../ai/config";
import { expandAiFunction } from "../ai/expand";
import { JobFailedError, type JobContext } from "../ai/jobs/registry";
import { aiJobsStore } from "../ai/jobs/store";
import { runInTransaction } from "../lib/client";
import { clock } from "../lib/clock";
import { AI_FAILED, askCollectionAi, runCollectionAiJob, validDrafts } from "./ai-collection-jobs";
import type { ExpandJobPayload, ExpandJobResult } from "./ai-jobs.service";
import { collectionsService } from "./collections.service";
import { lexemesService } from "./lexemes.service";

async function expandCollection(job: JobContext<ExpandJobPayload>, userId: string): Promise<ExpandJobResult> {
  const { collectionId, size, hint } = job.payload;
  // A collection deleted while the job waited: fail without spending the AI
  const collection = await collectionsService.findOwnedSummary(userId, collectionId, EXPAND_MAX_LEMMAS);
  if (!collection) throw new JobFailedError(AI_FAILED);

  const output = await askCollectionAi(expandAiFunction, { ...collection, size, hint }, userId);
  const drafts = validDrafts(output.entries, await lexemesService.validationContext());

  return await runInTransaction(async () => {
    // No valid entry left: done with nothing added (the AI was used, the unit stays spent)
    const saved = drafts.length === 0 ? [] : await lexemesService.saveMany(drafts);
    const candidates = [...new Set(saved.map((lexeme) => lexeme.senseIds[0]!))];
    const owned = await collectionsService.ownedSenseIds(userId, candidates);
    const chosen = candidates.filter((id) => !owned.has(id)).slice(0, size);
    const added = chosen.length === 0 ? [] : await collectionsService.addItems(userId, collectionId, chosen);

    const result: ExpandJobResult = { collectionId, addedCount: added.length };
    await aiJobsStore.saveResult(job.id, result, clock.now());
    return result;
  });
}

/** The unit reserved by POST /ai/collections/:id/expand goes back when the job fails for good. */
export const runExpandJob = (job: JobContext<ExpandJobPayload>) => runCollectionAiJob(job, expandCollection);
