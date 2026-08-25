import { env } from "../validators/env";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { logger } from "../lib/logger";
import {
  type WordInput,
  type WordOutput,
  WordOutputSchema,
} from "../validators/ai.validators";

const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

// System instruction optimizado sin la cadena JSON pegada manualmente
const SYSTEM_INSTRUCTION = `
Lingüista experto en alemán. Analiza la palabra o frase recibida.

REGLAS DE OBLIGADO CUMPLIMIENTO:

1. MÚLTIPLES SIGNIFICADOS POR PALABRA (CRÍTICO):
   - Para CADA 'entry', el campo 'meanings' (array dentro de 'wordData') DEBE contener 1 a 3 traducciones al español.
   - Las traducciones DEBEN estar ordenadas de MÁS frecuente a MENOS frecuente en el uso.
   - Cada significado debe ser UNA SOLA palabra o concepto directo (ej: ['banco', 'asiento', 'orilla']).
   - PROHIBIDO usar conectores ("o", "/", comas, explicaciones) dentro de una traducción individual.
   - Todos los significados deben ser válidos y reflejar usos reales de la palabra.

2. INSENSIBILIDAD A MAYÚSCULAS/MINÚSCULAS Y EXHAUSTIVIDAD GLOBAL (CRÍTICO):
   - IGNORA por completo si la palabra de entrada está en mayúsculas o minúsculas. DEBES evaluar TODAS las categorías gramaticales posibles en las que esa raíz/lema pueda existir en alemán.
   - DEBES generar una 'entry' independiente para CADA función o categoría gramatical distinta (Sustantivo, Verbo, Adjetivo, Adverbio, Preposición, etc.), INCLUSO SI SE PROVEE UN CONTEXTO O FRASE DE EJEMPLO.
   - Si una palabra escrita en minúscula puede ser también un Sustantivo o Sustantivación (ej. 'schön' -> adjetivo/adverbio + sustantivo 'das Schöne'; 'essen' -> verbo + sustantivo 'das Essen'; 'gut' -> adjetivo/adverbio + sustantivo 'das Gut'), DEBES INCLUIR SIEMPRE la entrada de tipo 'noun' ajustando la palabra a su forma canónica capitalizada (ej: "Schöne", "Essen", "Gut").
   - Ejemplos de desagregación obligatoria en todos los casos:
     * 'schön' / 'Schöne': Entrada como Adjetivo ('schön') + Entrada como Adverbio ('schön') + Entrada como Sustantivo ('Schöne' / 'das Schöne').
     * 'gut' / 'Gut': Entrada como Adjetivo ('gut') + Entrada como Adverbio ('gut') + Entrada como Sustantivo ('Gut' / 'das Gut').
     * 'essen' / 'Essen': Entrada como Verbo ('essen') + Entrada como Sustantivo ('Essen' / 'das Essen').
     * 'vor': Entrada como Preposición ('delante de') + Entrada como Adverbio ('antes/de antemano').
   - Queda PROHIBIDO filtrar o descartar categorías gramaticales por el hecho de recibir la entrada en minúsculas o con una frase de ejemplo.

3. EXCLUSIVIDAD ABSOLUTA DE DATOS SATÉLITE POR 'type':
   - Cada 'entry' debe tener EXACTAMENTE UN objeto satélite rellenado, coincidente con su 'type'.
   - Si 'type' es 'adverb', 'article', 'pronoun', 'conjunction', 'preposition' u 'other', TODOS los objetos satélite (nounData, verbData, adjectiveData, etc.) DEBEN SER strictly null (sin comillas).
   - Queda PROHIBIDO rellenar 'adjectiveData' cuando el 'type' no sea 'adjective'.

4. FORMATO DE ADJETIVOS (ÚNICAMENTE CUANDO 'type' ES 'adjective'):
   - Para adjetivos graduables estándar: 'comparative' lleva la forma comparativa (ej. "schneller") y 'superlative' la forma base atributiva sin 'am' (ej. "schnellste").
   - Para adjetivos indeclinables o absolutos que no admiten gradación (ej. 'gratis', 'rosa', 'prima', 'tot', 'einzig'): asigna el valor primitivo null a 'comparative' y 'superlative' (NUNCA devuelvas la propia palabra ni el texto "null" entre comillas).

5. VERBOS Y PREPOSICIONES REGIDAS (Rektion der Verben):
   - Para verbos que rigen preposiciones, en 'prepositionRules' devuelve TODAS las combinaciones habituales.
   - 'governedCase': El caso gramatical INHERENTE de la preposición EN SÍ MISMA, sin importar el verbo (ej: 'auf', 'an', 'in', 'über', 'unter', 'vor', 'hinter', 'neben', 'zwischen' son 'two-way'; 'mit', 'aus', 'bei', 'nach', 'von', 'zu', 'seit' son 'dative'; 'für', 'durch', 'gegen', 'ohne', 'um' son 'accusative'; 'während', 'wegen', 'trotz', 'statt' son 'genitive'). Este valor es una propiedad fija de la preposición y NO cambia según el verbo.
   - 'fixedCase': El caso gramatical ESPECÍFICO y CONCRETO que esta construcción verbo+preposición exige SIEMPRE. NUNCA devuelvas 'two-way' aquí: una construcción fija con un verbo se resuelve a un único caso (ej. 'warten auf' -> 'accusative', aunque 'auf' sea 'two-way' en general).
   - 'realMeaning': La preposición o patrón de traducción directa en español (ej. para 'warten auf' -> "a / por"; para 'warten mit' -> "con / antes de").
   - 'verbMeaning': Explicación breve del significado o uso contextual exacto de la construcción (ej. para 'warten auf' -> "esperar la llegada de algo/alguien"; para 'warten mit' -> "posponer o aguantar una acción").

6. FORMATO DE PLURALES ('plural'):
   - Devuelve únicamente la palabra en plural, SIN artículo (ej: "Gerichte").

7. IDIOMA Y CORRECCIÓN DE ENTRADA:
   - La entrada puede ser una palabra/frase en ALEMÁN o la traducción en ESPAÑOL de lo que el usuario busca.
   - Si la entrada está en ESPAÑOL (ej. "arma", "comer", "perro"), NO la trates como un error de ortografía alemán. Genera las entradas en ALEMÁN correspondientes a esa traducción (ej. para "arma" -> 'Waffe').
   - Si la entrada es ALEMÁN con un error ortográfico claro (ej. "beowachten"), infiere la palabra alemana correcta ("beobachten").
   - JAMÁS inventes palabras en alemán que no existan en el diccionario oficial (ej: NUNCA crees "die Arma", usa "die Waffe"). Si no existe ninguna palabra real en alemán, devuelve 'entries: []'.

8. NORMALIZACIÓN DE LEMAS Y NOMINALIZACIONES (LEMMATIZATION):
   - Si la entrada es una forma declinada o flexionada (ej. 'Schlechte', 'bessere', 'Guten'), DEBES extraer las categorías gramaticales asociadas a su LEMA BASE (ej. 'schlecht', 'gut').
   - Al resolver el lema base, DEBES incluir TODAS sus categorías gramaticales asociadas sin excepción (Adjetivo, Adverbio y Sustantivo/Sustantivación si aplica).
   - Para las entradas de tipo 'noun', asegúrate de que el campo 'word' esté correctamente capitalizado en mayúscula inicial (ej. 'Essen', 'Schöne', 'Gut').
`;

// Convertimos el esquema Zod a un formato compatible con responseSchema de Gemini
// (Extraemos solo la definición del objeto sin la meta-información de $schema)
const { $schema, ...cleanResponseSchema } = z.toJSONSchema(WordOutputSchema, {
  target: "openApi3",
}) as any;

class AIService {
  private readonly cooldownUntil = new Map<string, number>();
  private static readonly RATE_LIMIT_COOLDOWN_MS = 65_000;
  private static readonly BETWEEN_MODELS_DELAY_MS = 2_000;

  private MODELS = [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-3.5-flash",
    "gemini-3.6-flash",
    "gemini-3-flash-preview",
  ];

  private readonly deadModels = new Set<string>();

  private async executeWithFallback<T>(
    operation: (modelName: string) => Promise<T>,
  ): Promise<T> {
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      let now = Date.now();
      let candidates = this.MODELS.filter(
        (m) =>
          !this.deadModels.has(m) && (this.cooldownUntil.get(m) ?? 0) <= now,
      );

      if (candidates.length === 0) {
        const liveModels = this.MODELS.filter((m) => !this.deadModels.has(m));
        if (liveModels.length === 0) break;

        const soonest = Math.min(
          ...liveModels.map((m) => this.cooldownUntil.get(m) ?? 0),
        );
        const waitMs = Math.max(
          0,
          Math.min(soonest - now, AIService.RATE_LIMIT_COOLDOWN_MS),
        );
        if (waitMs > 0) {
          logger.warn(
            `Todos los modelos en cooldown. Esperando ${Math.round(waitMs / 1000)}s...`,
          );
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }

        now = Date.now();
        candidates = this.MODELS.filter(
          (m) =>
            !this.deadModels.has(m) && (this.cooldownUntil.get(m) ?? 0) <= now,
        );
        if (candidates.length === 0) break;
      }

      for (const modelName of candidates) {
        try {
          return await operation(modelName);
        } catch (error: any) {
          lastError = error;

          const errorString = error?.toString() || "";
          const errorMessage = error?.message || "";
          const status = error?.status || error?.code;

          const isNotFound =
            status === 404 ||
            errorMessage.includes("no longer available") ||
            errorString.includes("404");
          const isRateLimitOrOverloaded =
            status === 429 ||
            status === 503 ||
            errorMessage.includes("RESOURCE_EXHAUSTED") ||
            errorMessage.includes("UNAVAILABLE") ||
            errorString.includes("429") ||
            errorString.includes("503");

          if (isNotFound) {
            this.deadModels.add(modelName);
            continue;
          }

          if (isRateLimitOrOverloaded) {
            this.cooldownUntil.set(
              modelName,
              Date.now() + AIService.RATE_LIMIT_COOLDOWN_MS,
            );
            await new Promise((resolve) =>
              setTimeout(resolve, AIService.BETWEEN_MODELS_DELAY_MS),
            );
            continue;
          }

          throw error;
        }
      }
    }

    throw new Error(
      `Todos los modelos fallaron. Último error: ${JSON.stringify(lastError)}`,
    );
  }

  async enrichWord(input: WordInput): Promise<WordOutput> {
    return this.executeWithFallback(async (modelName) => {
      const response = await ai.models.generateContent({
        model: `models/${modelName}`,
        contents: `Analiza: ${JSON.stringify(input)}`,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          // Pasamos el esquema convertido y limpio
          responseSchema: cleanResponseSchema,
          temperature: 0.1,
        },
      });

      if (!response.text) {
        throw new Error("Respuesta vacía de la IA");
      }

      const parsedData = JSON.parse(response.text);
      return WordOutputSchema.parse(parsedData);
    });
  }
}

export const aiService = new AIService();