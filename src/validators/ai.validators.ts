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
      "Palabra SIEMPRE en alemán. Palabras léxicas en su lema (infinitivo, nominativo singular con mayúscula, forma positiva). Artículos y pronombres en su forma base en nominativo (ej: 'den' -> 'der', 'mich' -> 'ich'; 'die' y 'das' se mantienen). Prefijos sin guion y en minúscula (ej: 'aus', 'ver').",
    ),
  meanings: z
    .array(z.string())
    .min(1)
    .max(5)
    .describe(
      "Traducciones limpias al español en minúsculas y con tildes, ordenadas de más frecuente a menos frecuente. De 1 a 3 en general; de 1 a 5 en artículos y pronombres, cubriendo sus equivalencias de género y número (ej: artículo 'die' -> ['la', 'los', 'las']; pronombre 'sie' -> ['ella', 'ellos', 'ellas', 'usted', 'ustedes']). Cada una debe ser UNA SOLA palabra o locución, sin explicaciones ni sinónimos separados por 'o' / '/'.",
    ),
});

const NounDataSchema = z.object({
  gender: z.enum(["r", "e", "s"]),
  plural: z
    .string()
    .describe(
      "Forma plural del sustantivo SIN artículo (ej: 'Äpfel', 'Gerichte').",
    ),
  isNDeclension: z.boolean(),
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
    .min(1)
    .describe(
      "Significado original de la preposición por sí misma en español, independiente del verbo (ej: 'mit' -> 'con', 'über' -> 'sobre'). Una sola palabra o locución en minúsculas, sin '/' ni explicaciones.",
    ),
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
  effectOnSyntax: z
    .enum(["position_0", "position_1", "position_2"])
    .describe(
      "'position_0': coordinante que no altera el orden (und, aber, oder, denn, sondern). 'position_1': ocupa la posición 1 y el verbo va justo después (deshalb, trotzdem). 'position_2': subordinante que envía el verbo al final (weil, dass, obwohl).",
    ),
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
    "pronoun",
    "article",
    "prefix",
    "unknown",
  ]).describe(
    "Categoría gramatical de esta acepción. 'prefix' para prefijos verbales (separables como 'aus' o inseparables como 'ver'), aunque la misma palabra sea también preposición o adverbio. 'unknown' solo para palabras reales que no encajan en ninguna otra categoría (interjecciones, numerales).",
  ),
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
  // Generated BEFORE `entries` (see propertyOrdering in ai.service): gives the
  // model room to reason, which improves recall of readings and categories
  // analysis: z
  //   .string()
  //   .describe(
  //     "Razonamiento breve (máx. 80 palabras) ANTES de generar 'entries': 1) Lectura alemana: ¿es palabra alemana? Lectura española: ¿es palabra española? Si lo es, ¿qué palabras alemanas la traducen? (ej. 'mal' español -> 'schlecht'); 2) para cada palabra alemana resultante, TODAS sus categorías reales, indicando si aparece en las listas de prefijos; 3) para artículos y pronombres, su forma base en nominativo y sus equivalencias de género y número.",
  //   ),
  // No `.min(1)`: an empty list is the correct answer when no real German
  // word exists, and forcing one item would push the model to invent it
  entries: z
    .array(SingleWordEntrySchema)
    .describe(
      "Una entrada por cada combinación distinta de palabra alemana y categoría gramatical (nunca dos con el mismo 'word' y 'type'), incluyendo las lecturas en alemán y en español de la entrada. Vacío si no existe ninguna palabra alemana real.",
    ),
});

export type WordOutput = z.infer<typeof WordOutputSchema>;
