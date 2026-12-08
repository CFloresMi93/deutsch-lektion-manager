/**
 * Hooks run when senses enter a collection (specs/diccionario-colecciones.md).
 * Called inside the add-items transaction with the ids actually added.
 * Empty in P3: specs/frases.md fills it (sentence generation for new senses).
 */
export async function onSensesAdded(_senseIds: string[]): Promise<void> {}
