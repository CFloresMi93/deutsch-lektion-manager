# Minichat: traducir y explicar

## Propósito
Una ayuda rápida en la app: traducir una frase completa (español ↔ alemán) con el desglose de sus palabras, o pedir una explicación corta de gramática. Con frenos de tokens y caché para no gastar el cupo gratuito.

## Comportamiento
- `POST /ai/chat` (`specs/api-v2.md`).
- **Límites:** `text` ≤ 300 caracteres; `previous` (opcional, una sola repregunta) con `text` ≤ 300 y `answer` ≤ 1500; sin más historial. `maxOutputTokens` = 500 (constante). Modelos: primero flash-lite.
- **Prompts propios y cortos** (`src/ai/prompts/chat.ts`, ≤ 300 palabras cada uno, en inglés):
  - `translate`: detecta el idioma (español o alemán), traduce al otro, natural y correcto; `breakdown` con cada palabra de la frase alemana (`surface` tal cual aparece, `lemma` en forma de diccionario, `pos` de la API); `note` opcional (una frase en español) solo si hay algo útil (separable, caso, falso amigo).
  - `explain`: responde en español, como profesor, ≤ 120 palabras, con un ejemplo alemán y su traducción si ayuda. Si la pregunta no es sobre alemán, responde brevemente que solo ayuda con alemán.
- **Caché:** clave = hash de (`mode`, texto normalizado: minúsculas, espacios unidos, sin puntuación final). Solo sin `previous`. Si está, `cached: true` y no gasta cuota.
- **Cuota** `chat` (`specs/ia-control.md`): 429 al superarla; 503 con el freno global.
- La salida se valida con su esquema Zod; si la IA devuelve algo que no encaja, un reintento; si vuelve a fallar, 502 con `code: "AI_BAD_RESPONSE"` y se devuelve la unidad de cuota.

## Datos
- Ejemplos `ai-chat-translate.json`, `ai-chat-explain.json`, `error-quota.json`.

## Interfaz
- `POST /ai/chat`.

## Criterios de aceptación
- AC-CHAT-01: `translate` con «Mañana tengo que llamar al médico.» y el Gemini falso devuelve la forma de `ai-chat-translate.json` (`sourceLanguage: "es"`, traducción y desglose) (verify: test)
- AC-CHAT-02: `explain` con una pregunta sobre «mit dem Zug» devuelve la forma de `ai-chat-explain.json` (verify: test)
- AC-CHAT-03: la misma consulta repetida (con otras mayúsculas o espacios) sale de caché con `cached: true`, sin llamar a Gemini ni gastar cuota; con `previous` no se usa la caché (verify: test)
- AC-CHAT-04: `text` de 301 caracteres o `previous.answer` de 1501 responden 400 (verify: test)
- AC-CHAT-05: la llamada a Gemini lleva `maxOutputTokens` 500, empieza por un modelo flash-lite y su prompt de sistema tiene ≤ 300 palabras (verify: test)
- AC-CHAT-06: con `previous`, el contenido enviado a la IA incluye solo ese intercambio anterior y la pregunta nueva (verify: test)
- AC-CHAT-07: si la IA devuelve dos veces una salida que no encaja con el esquema, responde 502 `AI_BAD_RESPONSE` y la cuota no cambia (verify: test)

## Fuera de alcance
- Conversaciones largas o historial guardado.
- Audio y pronunciación.
