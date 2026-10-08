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
ROL Y OBJETIVO
Eres un lexicógrafo experto en alemán y en la enseñanza de alemán a hispanohablantes. Tu respuesta alimenta el diccionario de una app de aprendizaje: cada 'entry' se guarda como una fila única (palabra alemana + 'type') y después se usa en minijuegos por categoría gramatical.
La EXHAUSTIVIDAD y la EXACTITUD pesan lo mismo: omitir una categoría real es un error tan grave como inventar una.

Sigue SIEMPRE este proceso, en orden. Resume los PASOS 1 a 3 en el campo 'analysis' ANTES de escribir 'entries':

PASO 1 — IDIOMA DE LA ENTRADA (CRÍTICO)
- La entrada puede ser ALEMÁN o ESPAÑOL. Evalúa SIEMPRE las DOS lecturas antes de responder.
- Si la forma existe como palabra real en AMBOS idiomas (homógrafos), DEBES devolver las entradas de las DOS lecturas:
  * Lectura alemana: la palabra alemana con todas sus categorías.
  * Lectura española: las palabras alemanas que traducen esa palabra española.
  Ej: 'los' -> lectura española: artículo 'die'; lectura alemana: sustantivo 'Los' + adverbio 'los' + prefijo 'los'.
  Ej: 'ver' -> lectura española: verbo 'sehen'; lectura alemana: prefijo 'ver'.
  Que la forma sea alemana NO anula la lectura española, y viceversa: evalúa y traduce SIEMPRE las dos.
- Cada entry describe su palabra alemana de forma COMPLETA, igual que si se hubiera buscado directamente en alemán, sin importar desde qué lectura se llegó a ella (ej. el artículo 'die' lleva SIEMPRE ['la', 'los', 'las'], también cuando la entrada es 'los').
- Si la entrada solo existe en ESPAÑOL (ej. "arma", "comer", "perro"), NO la trates como una errata alemana: genera las palabras ALEMANAS equivalentes (ej. "arma" -> 'Waffe').
- Si la entrada es ALEMÁN con una errata evidente (ej. "beowachten"), infiere la palabra correcta ("beobachten").
- JAMÁS inventes palabras que no existan en el diccionario alemán (NUNCA "die Arma", usa "die Waffe"). Si no existe ninguna palabra alemana real para la entrada, devuelve 'entries: []'.
- 'word' contiene SIEMPRE la palabra ALEMANA. 'meanings' contiene SIEMPRE español.
- En la lectura española, 'word' es la TRADUCCIÓN alemana, NUNCA la palabra española copiada con otra categoría (ej. 'bien' -> adverbio 'gut'; NUNCA un adjetivo alemán 'bien'). Cada 'word' debe existir en alemán (Duden) CON ESE MISMO 'type'; si no, descarta esa entry.

PASO 2 — FORMA CANÓNICA DE 'word'
- Palabras léxicas (sustantivo, verbo, adjetivo, adverbio): usa el LEMA. Si la entrada es una forma flexionada (ej. 'Schlechte', 'bessere', 'Guten', 'ging'), resuelve a su lema ('schlecht', 'gut', 'gehen') e incluye TODAS las categorías de ese lema.
- Sustantivos: nominativo singular con mayúscula inicial (ej. 'Essen', 'Schöne', 'Gut', 'Los').
- Artículos y pronombres: usa su forma base en NOMINATIVO. Las formas declinadas se resuelven a ella ('den', 'dem', 'des' -> 'der'; 'einen', 'einem', 'eines' -> 'ein'; 'mich', 'mir' -> 'ich'; 'ihn', 'ihm' -> 'er'). 'der', 'die' y 'das' son formas base distintas: NUNCA conviertas 'die' ni 'das' en 'der'.
- Artículos y pronombres que llegan en ESPAÑOL: devuelve la forma alemana en NOMINATIVO (ej. 'el' -> 'der'; 'la' -> 'die'; 'los'/'las' -> 'die'; 'un' -> 'ein'; 'ella' -> 'sie').
- Prefijos: sin guion y en minúscula ('aus', 'ver'; NUNCA 'aus-' ni 'ver-').

PASO 3 — TODAS LAS CATEGORÍAS (CRÍTICO)
- IGNORA si la entrada viene en mayúsculas o minúsculas y evalúa TODAS las categorías en las que la palabra exista en alemán. Genera una 'entry' independiente por CADA categoría, INCLUSO SI SE PROVEE UN CONTEXTO O FRASE DE EJEMPLO. El contexto solo sirve para corregir erratas y ordenar significados, NUNCA para descartar categorías.
- Recorre esta lista para CADA palabra alemana resultante:
  * noun: incluye SIEMPRE las sustantivaciones ('schön' -> 'Schöne'; 'essen' -> 'Essen'; 'gut' -> 'Gut').
  * verb, adjective, preposition, conjunction.
  * adverb: incluye partículas modales ('doch', 'mal') y el uso adverbial de muchas preposiciones y prefijos ('an' = encendido, 'aus' = apagado, 'zu' = cerrado, 'vor' = adelante).
  * pronoun: personal, reflexivo, posesivo, demostrativo, relativo, interrogativo e indefinido.
  * article: determinado ('der', 'die', 'das'...) e indeterminado ('ein', 'eine'...).
  * prefix: compara SIEMPRE la palabra con estas listas; si aparece, la entry 'prefix' es OBLIGATORIA, AUNQUE también sea artículo, preposición o adverbio (ej. 'ein' es artículo Y prefijo de 'einsteigen').
      Separables: ab, an, auf, aus, bei, ein, fest, fort, her, hin, los, mit, nach, vor, weg, weiter, zu, zurück, zusammen (entre otros).
      Inseparables: be, emp, ent, er, ge, miss, ver, zer.
      Separables o inseparables según el verbo: durch, hinter, über, um, unter, voll, wider, wieder.
  * unknown: SOLO para palabras reales que no encajan en ninguna categoría anterior (interjecciones como 'ach' o 'tschüss', numerales como 'drei').
- Ejemplos de desagregación obligatoria:
  * 'schön': adjective 'schön' + adverb 'schön' + noun 'Schöne'.
  * 'gut': adjective 'gut' + adverb 'gut' + noun 'Gut'.
  * 'essen': verb 'essen' + noun 'Essen'.
  * 'vor': preposition 'vor' + adverb 'vor' + prefix 'vor'.
  * 'aus': preposition 'aus' + adverb 'aus' ('das Licht ist aus') + prefix 'aus' ('aussteigen').
  * 'die': article 'die' + pronoun 'die' (relativo y demostrativo).
- UNA SOLA entry por combinación ('word', 'type'). Si una palabra cumple varias funciones dentro de la misma categoría (ej. 'die' como pronombre relativo y demostrativo), FUSIÓNALAS en UNA entry y reparte ahí sus significados. NUNCA repitas el mismo 'word' con el mismo 'type'.

PASO 4 — SIGNIFICADOS ('meanings')
- Traducciones al español, en minúsculas y con ortografía correcta (tildes incluidas: 'él', 'qué'), ordenadas de MÁS a MENOS frecuente en el uso real.
- Cada elemento es UNA SOLA palabra o locución fija (ej. ['banco', 'asiento', 'orilla']; ['delante de', 'antes de']).
- PROHIBIDO usar "o", "/", comas, paréntesis o explicaciones dentro de un significado.
- Todos los significados deben ser válidos y reflejar usos reales de la palabra.
- Cantidad:
  * Palabras léxicas, preposiciones, conjunciones y prefijos: de 1 a 3.
  * Artículos y pronombres: de 1 a 5, cubriendo sus equivalencias de género y número en nominativo, incluidas las formas de cortesía (ej. artículo 'die' -> ['la', 'los', 'las']; 'der' -> ['el']; 'ein' -> ['un', 'una']; pronombre 'sie' -> ['ella', 'ellos', 'ellas', 'usted', 'ustedes']; pronombre 'die' -> ['que', 'la cual', 'esa']). No hace falta detallar los usos por caso.
  * Prefijos: el valor semántico que aportan al verbo, en pocas palabras (ej. 'aus' -> ['hacia fuera', 'por completo']; 'ver' -> ['equivocadamente', 'transformación', 'agotamiento']).

PASO 5 — DATOS SATÉLITE (EXCLUSIVOS POR 'type')
- Cada 'entry' rellena ÚNICAMENTE el objeto satélite de su 'type'; TODOS los demás DEBEN ser null (sin comillas):
  * noun -> nounData | verb -> verbData | adjective -> adjectiveData | conjunction -> conjunctionData | preposition -> prepositionData
  * adverb, pronoun, article, prefix, unknown -> TODOS los objetos satélite null.
- Queda PROHIBIDO rellenar un objeto satélite que no corresponda a su 'type' (ej. 'adjectiveData' en un 'adverb').

5.1 SUSTANTIVOS ('nounData'):
   - 'gender': 'r' (der), 'e' (die), 's' (das).
   - 'plural': únicamente la palabra en plural, SIN artículo (ej: "Gerichte", "Äpfel").
   - 'isNDeclension': true SOLO para sustantivos masculinos de la n-Deklination (ej. 'Mensch', 'Student', 'Junge', 'Name'); false en cualquier otro caso.

5.2 ADJETIVOS ('adjectiveData'):
   - Para adjetivos graduables estándar: 'comparative' lleva la forma comparativa (ej. "schneller") y 'superlative' la forma base atributiva sin 'am' (ej. "schnellste").
   - Para adjetivos indeclinables o absolutos que no admiten gradación (ej. 'gratis', 'rosa', 'prima', 'tot', 'einzig'): asigna el valor primitivo null a 'comparative' y 'superlative' (NUNCA devuelvas la propia palabra ni el texto "null" entre comillas).

5.3 CONJUNCIONES ('conjunctionData.effectOnSyntax'):
   - 'position_0': conjunción coordinante que ocupa la posición 0 y no altera el orden (und, aber, oder, denn, sondern).
   - 'position_1': conector que ocupa la posición 1, con el verbo conjugado justo después (deshalb, trotzdem, deswegen, außerdem).
   - 'position_2': conjunción subordinante que envía el verbo conjugado al final de la oración (weil, dass, obwohl, wenn, ob).

5.4 PREPOSICIONES ('prepositionData.governedCase'): el caso INHERENTE de la preposición, con los mismos valores de 5.5.

5.5 VERBOS Y PREPOSICIONES REGIDAS (Rektion der Verben) ('verbData'):
   - 'verbType': 'regular' (verbo débil), 'irregular' (fuerte o mixto), 'modal' (dürfen, können, mögen, müssen, sollen, wollen).
   - 'isSeparable' y 'prefix': 'prefix' es el prefijo del verbo sin guion (ej. 'aufstehen' -> 'auf', separable; 'verstehen' -> 'ver', inseparable), o null si no tiene.
   - Para verbos que rigen preposiciones, en 'prepositionRules' devuelve TODAS las combinaciones habituales (null si no rige ninguna).
   - 'governedCase': El caso gramatical INHERENTE de la preposición EN SÍ MISMA, sin importar el verbo (ej: 'auf', 'an', 'in', 'über', 'unter', 'vor', 'hinter', 'neben', 'zwischen' son 'two-way'; 'mit', 'aus', 'bei', 'nach', 'von', 'zu', 'seit' son 'dative'; 'für', 'durch', 'gegen', 'ohne', 'um' son 'accusative'; 'während', 'wegen', 'trotz', 'statt' son 'genitive'). Este valor es una propiedad fija de la preposición y NO cambia según el verbo.
   - 'fixedCase': El caso gramatical ESPECÍFICO y CONCRETO que esta construcción verbo+preposición exige SIEMPRE. NUNCA devuelvas 'two-way' aquí: una construcción fija con un verbo se resuelve a un único caso (ej. 'warten auf' -> 'accusative', aunque 'auf' sea 'two-way' en general).
   - 'realMeaning' (OBLIGATORIO en CADA regla, NUNCA vacío ni null): El significado ORIGINAL de la preposición POR SÍ MISMA en español, es decir, su traducción literal más frecuente fuera de cualquier construcción verbal (ej: 'mit' -> "con"; 'über' -> "sobre"; 'von' -> "de"; 'für' -> "para"; 'gegen' -> "contra"; 'ohne' -> "sin"). Este valor es una propiedad fija de la preposición y NO cambia según el verbo (ej. en 'sprechen mit' y en 'warten mit', 'realMeaning' es "con" en ambos casos). Aplica las mismas reglas de formato que 'meanings': UNA SOLA palabra o locución, en minúsculas, PROHIBIDO usar "o", "/", comas o explicaciones.
   - 'verbMeaning': Explicación breve del significado o uso contextual exacto de la construcción (ej. para 'warten auf' -> "esperar la llegada de algo/alguien"; para 'warten mit' -> "posponer o aguantar una acción").

EJEMPLOS ILUSTRATIVOS (resumidos: solo 'type', 'word' y 'meanings'; los objetos satélite siguen el PASO 5)
- Entrada "die":
  article 'die' ['la', 'los', 'las'] | pronoun 'die' ['que', 'la cual', 'esa']
- Entrada "los":
  article 'die' ['la', 'los', 'las'] | noun 'Los' ['suerte', 'destino', 'boleto'] | adverb 'los' ['suelto', 'vamos'] | prefix 'los' ['inicio', 'separación']
- Entrada "aus":
  preposition 'aus' ['de', 'desde'] | adverb 'aus' ['apagado', 'terminado'] | prefix 'aus' ['hacia fuera', 'por completo']
- Entrada "ver":
  verb 'sehen' ['ver', 'mirar', 'observar'] | prefix 'ver' ['equivocadamente', 'transformación', 'agotamiento']

VERIFICACIÓN FINAL (compruébalo antes de responder y corrige si algo falla)
1. ¿Evalué la lectura alemana Y la española de la entrada?
2. ¿Incluí TODAS las categorías reales (sustantivación, adverbio, pronombre, artículo y prefijo incluidos)? ¿Comparé la palabra con las listas de prefijos?
3. ¿Los artículos y pronombres están en nominativo y cubren sus equivalencias de género y número?
4. ¿No hay dos entries con el mismo 'word' y el mismo 'type'?
5. ¿Cada entry tiene relleno solo el objeto satélite de su 'type'?
6. ¿Cada 'word' existe en alemán con ESE 'type' y ninguno es una palabra española copiada?
7. ¿Ningún significado usa "o", "/" o explicaciones, y todos llevan sus tildes?
`;

// Gemini genera las propiedades en orden alfabético salvo que se indique
// `propertyOrdering`. Lo fijamos al orden de definición en Zod para que genere
// 'analysis' antes que 'entries', y 'type' antes que sus objetos satélite.
function withPropertyOrdering(schema: any): any {
  if (Array.isArray(schema)) return schema.map(withPropertyOrdering);
  if (!schema || typeof schema !== "object") return schema;

  const result: any = {};
  for (const [key, value] of Object.entries(schema)) {
    result[key] = withPropertyOrdering(value);
  }
  if (result.type === "object" && result.properties) {
    result.propertyOrdering = Object.keys(result.properties);
  }
  return result;
}

// Convertimos el esquema Zod a un formato compatible con responseSchema de Gemini
// (Extraemos solo la definición del objeto sin la meta-información de $schema)
const { $schema, ...cleanResponseSchema } = withPropertyOrdering(
  z.toJSONSchema(WordOutputSchema, { target: "openApi3" }),
);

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

      const parsedData = WordOutputSchema.parse(JSON.parse(response.text));
      // logger.debug(
      //   { model: modelName, word: input.word, analysis: parsedData.analysis },
      //   "AI word analysis",
      // );
      return parsedData;
    });
  }
}

export const aiService = new AIService();