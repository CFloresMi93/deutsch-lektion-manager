/**
 * Hooks run when senses enter a collection (specs/diccionario-colecciones.md).
 * Called inside the add-items transaction with the ids actually added.
 */
import { enqueueSentences } from "./sentences-job";

/** Queues sentence generation for the added senses that lack sentences (specs/frases.md). */
export async function onSensesAdded(senseIds: string[]): Promise<void> {
  await enqueueSentences(senseIds);
}
