# Evaluación de P8 (Ampliar colección con IA) — 2026-12-12

## Qué se puede hacer ya
- `POST /ai/collections/:id/expand` con `size` 10/20/30 y `hint` opcional (3–120, recortada, o `null`): 202 con `jobId`; colección ajena o inexistente → 404 `NOT_FOUND` sin gastar cuota; 429 con la cuota `collections` (compartida con crear) y 503 con el freno.
- El trabajo `expand` lee título, descripción y hasta 500 lemas (los más recientes), pide `size × 1,3` entradas nuevas, valida cada una sin reintento, guarda sin duplicar, quita lo que ya está en colecciones propias, añade los `size` primeros (encola sus frases) y guarda `addedCount`. Idempotente.
- `GET /ai/jobs/:id` con `kind`, `collectionId` (desde que se acepta) y `addedCount`.

## Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 645 OK, 0 fallos; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK, con «ampliar la colección en 10» (addedCount=10, 1 llamada a Gemini) y «leer la colección ampliada» (20 palabras).
- Sondeo HTTP propio (app en memoria, Gemini falso): sin cuerpo, id no uuid, `size: "10"`, hint «  ab  » y clave extra → 400; sin clave → 401; colección de otro usuario o inexistente → 404 `NOT_FOUND`; ampliar una colección vacía sin la clave `hint` → 202 y `done` con `addedCount` 10 y la colección con 10 palabras en el orden de la IA; segunda tanda con las mismas 13 entradas → solo las 3 que faltaban; cuota `collections` sube 1 por petición.
- Muestra de regresión P0–P7: la suite completa (incluye todos los criterios anteriores) y el escenario completo pasan.

## Notas por criterio
| Criterio | Resultado |
|---|---|
| AC-AMPLIAR-01, 02, 08 | Pasan (tests de `tests/api/ai-expand.test.ts` y sondeo) |
| AC-AMPLIAR-03 a 07, 10 | Pasan (tests de `tests/ai/expand-job.test.ts`; 04 y 05 también en el sondeo) |
| AC-AMPLIAR-09 | Pasa (ejemplos `ai-job-*.json` validados) |
| AC-AMPLIAR-11 | Pasa (escenario) |

- Funcionalidad: pasa. Profundidad: pasa (también colección borrada en espera → `failed` `AI_FAILED` sin IA, con test). Experiencia: pasa. Calidad de código: pasa (lo común con `collection` extraído a `ai-collection-jobs.ts`, `kind → handler` en el registro, prompt con las reglas compartidas, sin SQL en controllers).
- El MCP de Playwright no conectó; no hace falta para esta API sin interfaz.

## Qué necesito de ti
- Nada nuevo de P8. Siguen abiertos N008–N015.
