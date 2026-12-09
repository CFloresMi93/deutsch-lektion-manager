# Evaluación de P7 (Minichat), segunda vuelta — 2026-12-09

Desde la evaluación anterior solo cambiaron las specs (forma de detalle en `POST`/`PATCH /collections` y 8 ejemplos de rutas v1) y el test de contrato (T053). Sin cambios de producto.

## Qué se puede hacer ya
- `POST /ai/chat` en `translate` y `explain`, con caché normalizada, cuota `chat`, límites de 300/1500 caracteres y 502 `AI_BAD_RESPONSE` sin gastar cuota.
- Todas las rutas de `api-v2.md`, incluidas las 8 rutas v1 que siguen igual, están en el contrato con su ejemplo.

## Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 607 OK, 0 fallos; `bun run contract --check` y `seed:closed-classes --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- Sondeo HTTP propio (app en memoria, Gemini falso):
  - Minichat: translate 200 con la forma del ejemplo; la misma frase con otras mayúsculas/espacios/«!» → `cached: true` sin llamada nueva; explain 200; texto 301 y `previous.answer` 1501 → 400, 300/1500 → 200; salida inválida → 502 `AI_BAD_RESPONSE`; cuota chat 3 (las 3 válidas, la fallida no cuenta); sin clave → 401.
  - `POST /collections` 201 y `PATCH /collections/:id` 200 con `{ collection, items }` y los ítems completos (claves iguales al ejemplo); PATCH de otro usuario → 404.
  - Rutas v1 con ejemplo: claves y estados iguales a los ejemplos en las 8.
- Muestra de regresión P0–P6: la suite completa y el escenario pasan.

## Notas por criterio
| Criterio | Resultado |
|---|---|
| AC-CHAT-01 a AC-CHAT-07 | Pasan (tests y sondeo) |
| AC-CONTRATO-08 (F062) | Pasa: ejemplos v1 reconocidos, en el contrato y no retirados |

- Funcionalidad: pasa. Profundidad: pasa. Experiencia: pasa (salvo los textos de `message` de abajo, que la app no debería leer). Calidad de código: pasa (T053 solo toca el test, que lee la spec en vez de listas fijas).
- El MCP de Playwright no conectó; no hace falta para esta API sin interfaz.

## Qué necesito de ti
- **N014** (spec-issue): 6 de los ejemplos v1 nuevos traen un `message` distinto del que la API da desde la v1 (login, pow, lista, comunidad, save, unsave). He mantenido los de la v1 porque `api-v2.md` dice que esas rutas siguen igual y manda sobre los ejemplos. Decide si se corrigen los ejemplos (en los dos repos) o cambia la API.
- Siguen abiertos N008–N012.
