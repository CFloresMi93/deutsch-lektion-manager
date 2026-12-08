# Banco de frases y revisión con IA

## Propósito
Los juegos «Completar frases» y «Traducir frases» de la app necesitan frases reales que usen los sentidos de las colecciones. El backend las genera con IA, las valida, las guarda (compartidas entre todos) y las sirve; nunca crecen sin techo. Además, la app puede pedir que la IA revise una traducción que el comprobador no aceptó.

## Comportamiento
- **Tablas:** `sentences` (`id`, `de`, `es`, `template`, `slots` jsonb, `accepted` text[] (1–4), `served_count`, `created_at`) y `sentence_senses` (`sentence_id`, `sense_id`, cascade en los dos). Forma JSON en `specs/api-v2.md` («Sentence»).
- **Cuándo se generan:** el gancho `onSensesAdded(senseIds)` (`specs/diccionario-colecciones.md`) encola un trabajo `kind: "sentences"` con los sentidos que tienen menos de `SENTENCES_MIN` = 3 frases. También `GET /sentences` encola los de `preparing` que no estén ya en cola (por si un trabajo se perdió). No hay generación periódica.
- **Trabajo `sentences`:** agrupa hasta 10 sentidos por llamada a la IA (prompt `src/ai/prompts/sentences.ts`), pide para cada sentido las frases que le faltan hasta 3, y para cada frase: `de`, `es`, `template`, `slots`, `accepted` (hasta 4) según `specs/api-v2.md`. Reglas del prompt:
  - Frases naturales y cotidianas de 5 a 14 palabras; variar persona, tiempo (presente, Perfekt, Präteritum de *sein/haben*/modales, futuro) y tipo de oración entre las frases de un mismo sentido.
  - Verbos de las colecciones: en oración principal la plantilla lleva siempre `{V2}` en la posición final del verbo, aunque no haya segunda parte. El verbo es el conjugado de su oración (no infinitivo tras un modal); con su pronombre reflexivo como hueco `R` si el sentido es reflexivo y su preposición como hueco `P` si la tiene.
  - Sustantivos: dentro de un grupo nominal `N` con su caso, número y determinante; contracción (`zum`, `im`…) dentro del hueco con `preposition`.
  - Sujeto como hueco `S` cuando es pronombre personal (`pronoun: true`); si es un grupo nominal, `pronoun: false`.
  - Adjetivos, adverbios, expresiones y clases cerradas aparecen en el texto (sin hueco propio).
  - `accepted`: la primera igual a `de`; las demás, variantes correctas de orden o sinónimos habituales.
- **Validación determinista** (`src/ai/validate/sentence.ts`): rellenar `template` (regla de `specs/api-v2.md`) da exactamente `de`; cada marcador aparece una vez y cada hueco tiene su marcador; con verbo en oración principal hay `{V2}` y en subordinada no; `accepted[0] == de`; 1–4 aceptadas sin repetidas (con el comprobador de igualdad: minúsculas, espacios y puntuación final ignorados); `senseIds` incluye el sentido pedido y todos los `senseId` de los huecos; el sentido pedido aparece como hueco (si es verbo o sustantivo) o su lema o una forma suya aparece en `de` (resto); longitud 5–14 palabras; enums válidos. Lo que no pasa se descarta sin reintento; el sentido sigue en `preparing` y se vuelve a encolar en la siguiente petición.
- **Techos:** nunca más de `SENTENCES_MAX` = 6 por sentido; nunca más de `MAX_SENTENCES` = 150 000 en total; si `isDatabaseNearLimit()` (`specs/ia-control.md`), no se generan frases nuevas salvo sustituciones.
- **Rotación sin crecer:** al servir, `served_count` suma 1 por frase devuelta. Cuando una frase supera `SENTENCE_ROTATE_AFTER` = 200 usos, se encola su sustitución: se genera una frase nueva para el mismo sentido y, solo si pasa la validación, se borra la vieja (el número de frases del sentido no cambia).
- **Limpieza** (gancho del mantenimiento de `specs/ia-control.md`): borra las frases cuyos sentidos no están ya en ninguna colección.
- **`GET /sentences?collectionIds=`**: devuelve todas las frases de los sentidos de esas colecciones (sin repetir) y `preparing` con los sentidos de esas colecciones que tienen menos de 3. Es lectura: no gasta cuota ni llama a la IA.
- **`POST /ai/review`** (`specs/api-v2.md`): con `sentenceId` y `answer`:
  1. Si `answer` coincide (igualdad normalizada) con una aceptada: `correct: true`, `added: false`, sin IA.
  2. Busca en caché por (`sentenceId`, respuesta normalizada); si está, la devuelve con `cached: true` sin gastar cuota.
  3. Si no, gasta cuota `rework` y pregunta a la IA (flash-lite primero) si `answer` es una traducción alemana correcta de `es` con el mismo significado; respuesta `{ correct, explanation }` (explicación en español, una frase, ≤ 140 caracteres).
  4. Si es correcta y la frase tiene menos de 4 aceptadas, la añade (`added: true`).
  5. Guarda en caché.

## Datos
- Constantes `SENTENCES_MIN`, `SENTENCES_MAX`, `MAX_SENTENCES`, `SENTENCE_ROTATE_AFTER` en `src/ai/config.ts`.
- Ejemplos `sentences.json` y `ai-review.json`.

## Interfaz
- `GET /sentences`, `POST /ai/review`.

## Criterios de aceptación
- AC-FRASES-01: añadir a una colección 12 sentidos sin frases encola trabajos que, con el Gemini falso, hacen 2 llamadas (10 + 2 sentidos) y dejan 3 frases válidas por sentido (verify: test)
- AC-FRASES-02: una frase cuya plantilla rellenada no da `de`, o sin hueco para el verbo pedido, se descarta; su sentido aparece en `preparing` de `GET /sentences` y se vuelve a encolar (verify: test)
- AC-FRASES-03: las tres frases de `sentences.json` pasan la validación tal cual (verify: test)
- AC-FRASES-04: `GET /sentences?collectionIds=` devuelve las frases de los sentidos de esas colecciones sin repetir, con la forma de `sentences.json`, y suma 1 a `served_count` de cada una (verify: test)
- AC-FRASES-05: un sentido nunca pasa de 6 frases; con `MAX_SENTENCES` alcanzado (valor bajo inyectado) o con la base de datos por encima del 70 % (tamaño simulado), no se generan frases nuevas (verify: test)
- AC-FRASES-06: una frase con `served_count` por encima de 200 se sustituye por una nueva del mismo sentido; el número de frases del sentido no cambia; si la nueva no pasa la validación, la vieja se queda (verify: test)
- AC-FRASES-07: el mantenimiento borra las frases de un sentido que se quitó de todas las colecciones y conserva las de los que siguen en alguna (verify: test)
- AC-FRASES-08: `POST /ai/review` con una respuesta igual a una aceptada (con otras mayúsculas y sin punto final) responde `correct: true` sin llamar a la IA ni gastar cuota (verify: test)
- AC-FRASES-09: `POST /ai/review` con una respuesta nueva que la IA falsa da por buena responde con la forma de `ai-review.json`, la añade a `accepted` (si hay menos de 4) y gasta una unidad de `rework`; la misma respuesta de otro usuario sale de caché sin gastar cuota (verify: test)
- AC-FRASES-10: `POST /ai/review` con una frase inexistente responde 404; con la cuota agotada, 429; con el freno global, 503 (verify: test)
- AC-FRASES-11: el escenario automático añade sentidos a una colección, espera a que el trabajo de frases termine y lee `GET /sentences` con 3 frases por sentido (verify: eval)

## Fuera de alcance
- Generación diaria o periódica.
- Frases con niveles de dificultad.
