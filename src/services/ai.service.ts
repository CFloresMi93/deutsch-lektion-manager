import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env } from "../validators/env";
import {
  type WordInput,
  type WordOutput,
  WordOutputSchema,
} from "../validators/ai.validators";

const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

// Generamos la representación JSON Schema exacta para incluirla en el prompt
const expectedJsonSchema = JSON.stringify(
  z.toJSONSchema(WordOutputSchema, { target: "openApi3" }),
  null,
  2,
);

const SYSTEM_INSTRUCTION = `
Eres un lingüista experto en el idioma alemán. Tu tarea es analizar la palabra o frase recibida.

REGLAS DE OBLIGADO CUMPLIMIENTO:

1. REGLAS PARA VERBOS Y PREPOSICIONES REGIDAS (Rektion der Verben):
   - Si la entrada es un verbo que rige preposiciones en alemán (ejemplos: "sprechen", "warten", "denken", "sich freuen", "achten"), DEBES devolver en 'prepositionRules' un array con TODAS las combinaciones de preposición + caso habituales.
   - NUNCA devuelvas 'prepositionRules' como null si el verbo habitualmente lleva preposiciones.
   
   DIFERENCIACIÓN EN 'prepositionRules':
   - 'realMeaning': Debe contener el significado literal/aislado de la preposición en español (ej: para "mit" -> "con", para "über" -> "sobre / encima de", para "von" -> "de / desde").
   - 'verbMeaning': Debe contener el matiz o contexto funcional que adquiere al unirse a este verbo específico en español (ej: para "sprechen über" -> "hablar sobre un tema/algo", para "sprechen mit" -> "hablar con alguien").

2. FORMATO DE 'meaning':
   - El campo 'meaning' debe contener ÚNICAMENTE UNA PALABRA (o un concepto directo único).
   - Queda estrictamente PROHIBIDO usar conectores como "o", "/", o comas para listar sinónimos.
   - Si la palabra tiene múltiples sinónimos o significados distintos, DEBES crear un elemento separado en el array 'entries' para CADA acepción.

3. FORMATO DE PLURALES EN SUSTANTIVOS ('plural'):
   - Devuelve ÚNICAMENTE la palabra en plural, SIN artículo (ejemplo: "Gerichte", NO "die Gerichte").

4. EXCLUSIVIDAD DE DATOS SATÉLITE:
   - Según el 'type' de la entrada, rellena ÚNICAMENTE el objeto satélite correspondiente (ejemplo: si type es 'verb', rellena 'verbData' y deja los demás como null).

FORMATO OBLIGATORIO DE SALIDA:
Debes responder ÚNICAMENTE con un objeto JSON que cumpla estrictamente con la siguiente estructura (JSON Schema):
${expectedJsonSchema}
`;

class AIService {
  private MODELS = [
    "gemini-3.1-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-3-flash",
    "gemini-2.5-flash",
    "gemini-3.5-flash-lite",
  ];

  private currentIndex = 0;

  private async executeWithFallback<T>(
    operation: (modelName: string) => Promise<T>,
  ): Promise<T> {
    let lastError: unknown = null;

    for (let attempts = 0; attempts < this.MODELS.length; attempts++) {
      const modelName = this.MODELS[this.currentIndex]!;

      try {
        return await operation(modelName);
      } catch (error: any) {
        lastError = error;

        const isRateLimit =
          error?.status === 429 ||
          error?.message?.includes("RESOURCE_EXHAUSTED") ||
          error?.toString().includes("429");

        if (isRateLimit) {
          console.warn(
            `[AIService] Cuota agotada en ${modelName}. Saltando al siguiente modelo...`,
          );
          this.currentIndex = (this.currentIndex + 1) % this.MODELS.length;
          continue;
        }

        throw error;
      }
    }

    throw new Error(
      `Todos los modelos agotaron su cuota. Último error: ${JSON.stringify(lastError)}`,
    );
  }

  async enrichWord(input: WordInput): Promise<WordOutput> {
    return this.executeWithFallback(async (modelName) => {
      const response = await ai.models.generateContent({
        model: `models/${modelName}`,
        contents: `Analiza esta entrada: ${JSON.stringify(input)}`,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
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
