import { z } from "zod";

// -------------------------------------------------------------
// 1. OBJETO DE ENTRADA (Input)
// -------------------------------------------------------------
export const WordInputSchema = z.object({
  word: z
    .string()
    .describe("La palabra en alemán o español que se desea analizar"),
  context: z
    .string()
    .optional()
    .describe("Contexto opcional o frase donde aparece la palabra"),
});

export type WordInput = z.infer<typeof WordInputSchema>;

// -------------------------------------------------------------
// 2. ESQUEMAS SECUNDARIOS Y SATÉLITES
// -------------------------------------------------------------
const BaseWordDataSchema = z.object({
  word: z
    .string()
    .describe(
      "Palabra en alemán en su forma base (infinitivo, nominativo singular, etc.)",
    ),
  meanings: z
    .array(z.string())
    .min(1)
    .max(3)
    .describe(
      "Array de 1 a 3 traducciones limpias al español en minúsculas. Cada una debe ser UNA SOLA palabra o concepto directo, sin explicaciones ni sinónimos separados por 'o' / '/'. Ordenadas de más frecuente a menos frecuente.",
    ),
});

const NounDataSchema = z.object({
  gender: z.enum(["r", "e", "s"]),
  plural: z
    .string()
    .describe(
      "Forma plural del sustantivo SIN artículo (ej: 'Äpfel', 'Gerichte').",
    ),
  isNDeclinison: z.boolean(),
});

// Regla individual para preposiciones regidas
const VerbPrepositionRuleSchema = z.object({
  word: z
    .string()
    .describe("La preposición en alemán (ej: 'mit', 'über', 'von', 'an')"),
  governedCase: z
    .enum(["accusative", "dative", "genitive", "two-way"])
    .describe(
      "El caso gramatical INHERENTE de esta preposición en general, independiente del verbo (ej: 'auf' es 'two-way', 'mit' es 'dative', 'für' es 'accusative', 'während' es 'genitive').",
    ),
  fixedCase: z
    .enum(["accusative", "dative", "genitive"])
    .describe(
      "El caso gramatical ESPECÍFICO que esta construcción verbo+preposición exige SIEMPRE. NUNCA 'two-way': una construcción fija se resuelve a un único caso concreto.",
    ),
  realMeaning: z
    .string()
    .describe("Significado exacto de la preposición por si misma"),
  verbMeaning: z
    .string()
    .describe(
      "El contexto o significado en español (ej: 'con alguien', 'sobre un tema')",
    ),
});

const VerbDataSchema = z.object({
  verbType: z.enum(["regular", "irregular", "modal"]),
  isSeparable: z.boolean(),
  prefix: z.string().nullable(),
  present3sg: z.string(),
  preterite3sg: z.string(),
  perfectParticiple: z.string(),
  auxiliary: z.enum(["haben", "sein", "both"]),
  reflexive: z.boolean(),
  // Ahora es un ARRAY de reglas para soportar múltiples preposiciones por verbo
  prepositionRules: z
    .array(VerbPrepositionRuleSchema)
    .nullable()
    .describe(
      "Lista COMPLETA de todas las preposiciones regidas (Rektion der Verben) habituales del verbo. Si el verbo usa varias (ej. sprechen mit, sprechen über, sprechen von), se DEBEN incluir TODAS en este array.",
    ),
});

const AdjectiveDataSchema = z.object({
  comparative: z.string(),
  superlative: z.string(),
  isIrregular: z.boolean(),
});

const ConjunctionDataSchema = z.object({
  effectOnSyntax: z.enum(["position_0", "position_1", "subordinating"]),
});

const PrepositionDataSchema = z.object({
  governedCase: z.enum(["accusative", "dative", "genitive", "two-way"]),
});

// -------------------------------------------------------------
// 3. ESQUEMA DE UNA ACEPCIÓN INDIVIDUAL
// -------------------------------------------------------------
export const SingleWordEntrySchema = z.object({
  type: z.enum([
    "noun",
    "verb",
    "adjective",
    "adverb",
    "conjunction",
    "preposition",
    "pronoum",
    "article",
    "prefix",
    "other",
  ]),
  wordData: BaseWordDataSchema,
  nounData: NounDataSchema.nullable(),
  verbData: VerbDataSchema.nullable(),
  adjectiveData: AdjectiveDataSchema.nullable(),
  conjunctionData: ConjunctionDataSchema.nullable(),
  prepositionData: PrepositionDataSchema.nullable(),
});

export type SingleWordEntry = z.infer<typeof SingleWordEntrySchema>;

// -------------------------------------------------------------
// 4. OBJETO DE SALIDA GLOBAL
// -------------------------------------------------------------
export const WordOutputSchema = z.object({
  entries: z
    .array(SingleWordEntrySchema)
    .min(1)
    .describe(
      "Lista de acepciones o significados de la palabra. Si la palabra tiene varios significados, géneros o tipos gramaticales distintos, se incluirá un elemento en el array por cada uno.",
    ),
});

export type WordOutput = z.infer<typeof WordOutputSchema>;
