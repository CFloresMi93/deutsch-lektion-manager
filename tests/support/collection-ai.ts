// Fake Gemini answers for the collection prompt (src/ai/schemas/collection.ts):
// entries with the shape of an enrichment entry and one sense each.
import type { CollectionOutput } from "../../src/ai/schemas/collection";

type Entry = CollectionOutput["entries"][number];

const sense = (translation: string, exampleDe: string | null = null) => ({
  translations: [translation],
  note: null,
  reflexive: "none" as const,
  preposition: null,
  auxiliary: null,
  exampleDe,
  exampleEs: null,
});

/** A valid noun entry (pass a lowercase lemma to get one that fails validation). */
export const nounEntry = (lemma: string, translation: string, plural = `${lemma}e`): Entry => ({
  lemma,
  pos: "noun",
  noun: { gender: "r", plural, genitiveSingular: `${lemma}s`, number: "both", nDeclension: false },
  verb: null,
  adjective: null,
  senses: [sense(translation, `Der ${lemma} ist hier.`)],
});

export const verbEntry = (lemma: string, translation: string, verb: NonNullable<Entry["verb"]>): Entry => ({
  lemma,
  pos: "verb",
  noun: null,
  verb,
  adjective: null,
  senses: [sense(translation)],
});

/** Thirteen valid nouns (a collection of 10 asks for 13 entries). */
export const MEDICAL_NOUNS: [string, string][] = [
  ["Termin", "cita"],
  ["Schmerz", "dolor"],
  ["Husten", "tos"],
  ["Rezept", "receta"],
  ["Notfall", "urgencia"],
  ["Verband", "vendaje"],
  ["Patient", "paciente"],
  ["Puls", "pulso"],
  ["Magen", "estómago"],
  ["Zahn", "diente"],
  ["Kopf", "cabeza"],
  ["Rücken", "espalda"],
  ["Hals", "garganta"],
];

export const medicalEntries = (): Entry[] => MEDICAL_NOUNS.map(([lemma, translation]) => nounEntry(lemma, translation));

/** Thirteen more valid nouns of the same topic, none of them in MEDICAL_NOUNS (an expand of 10 asks for 13). */
export const MORE_MEDICAL_NOUNS: [string, string][] = [
  ["Fieber", "fiebre"],
  ["Pflaster", "tirita"],
  ["Tablette", "pastilla"],
  ["Salbe", "pomada"],
  ["Spritze", "inyección"],
  ["Blut", "sangre"],
  ["Knie", "rodilla"],
  ["Arm", "brazo"],
  ["Bein", "pierna"],
  ["Auge", "ojo"],
  ["Ohr", "oreja"],
  ["Finger", "dedo"],
  ["Fuß", "pie"],
];

export const moreMedicalEntries = (): Entry[] =>
  MORE_MEDICAL_NOUNS.map(([lemma, translation]) => nounEntry(lemma, translation));

export const collectionAnswer = (entries: Entry[], title = "Ir al médico", description = "Palabras para la consulta"): CollectionOutput => ({
  title,
  description,
  entries,
});
