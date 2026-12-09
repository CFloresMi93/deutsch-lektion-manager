# Evaluación de P7 (Minichat) — 2026-12-09

## Qué se puede hacer ya
- `POST /ai/chat` en modo `translate` («Mañana tengo que llamar al médico.» → «Morgen muss ich den Arzt anrufen.» con 6 palabras en el desglose y nota) y en modo `explain` (pregunta sobre «mit dem Zug» → explicación en español con ejemplo).
- La misma consulta con otras mayúsculas, espacios o signo final sale de caché (`cached: true`), sin Gemini ni cuota, incluso con el freno global activo.
- Una repregunta (`previous`) envía a la IA solo ese intercambio y la pregunta nueva, y no usa la caché.

## Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 596 OK, 0 fallos; `bun run contract --check` y `seed:closed-classes --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK (incluye los dos pasos de minichat).
- Sondeo HTTP propio sobre la app en memoria con el Gemini falso:
  - translate → 200, modelo `gemini-3.1-flash-lite`, `maxOutputTokens` 500, contenido `{"text": ...}`; cuota chat 1.
  - «  MAÑANA tengo   que llamar al médico  » y «…médico?» → 200 de caché, sigue 1 llamada y cuota 1.
  - text 301, previous.answer 1501, mode desconocido, texto vacío, clave extra → 400; sin API key → 401.
  - explain con previous dos veces → 2 llamadas (sin caché), prompt de sistema de 82 palabras.
  - explain de 130 palabras, salida sin esquema y `pos` inventado → 502 `AI_BAD_RESPONSE`, cuota sin cambios.
  - freno global activo → 503 `AI_UNAVAILABLE`; lo cacheado sigue respondiendo 200.
- Muestra de regresión: la suite completa (P0–P6) y el escenario pasan.

## Notas por criterio
| Criterio | Resultado |
|---|---|
| AC-CHAT-01 | Pasa: forma de `ai-chat-translate.json` |
| AC-CHAT-02 | Pasa: forma de `ai-chat-explain.json` |
| AC-CHAT-03 | Pasa: caché normalizada, sin Gemini ni cuota; con previous no hay caché |
| AC-CHAT-04 | Pasa: 400 con 301 / 1501 |
| AC-CHAT-05 | Pasa: 500 tokens, flash-lite primero, prompts ≤ 300 palabras |
| AC-CHAT-06 | Pasa: solo el intercambio anterior y la pregunta |
| AC-CHAT-07 | Pasa: 502 y la unidad se devuelve |

## Notas
- Funcionalidad: pasa. Profundidad: pasa (límites, caché, cuota, freno y reintento como dice la especificación). Experiencia: pasa (respuestas `{ message, data }` y errores con código; los 400 de validación siguen el formato de `@hono/zod-validator`, como fija `api-v2.md`). Calidad de código: pasa (las dos funciones de IA son datos sobre `defineAiFunction`, un único servicio y controlador, prompts y esquemas separados, sin duplicación; tests con respuestas compartidas).
- El MCP de Playwright no conectó; no hace falta para esta API sin interfaz.
- En las respuestas de caché las claves salen en otro orden (vienen de jsonb); el contenido es el mismo y no afecta a la app.

## Qué necesito de ti
- Nada nuevo en esta fase.
