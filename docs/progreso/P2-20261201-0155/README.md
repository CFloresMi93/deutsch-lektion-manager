# Evaluación de P2 (segunda) — 2026-12-01 01:55

Reevaluación tras T020 (`runInTransaction` anidado como savepoint, respuesta a N002).

## Qué se puede hacer ahora
- Buscar colecciones de otros (`GET /collections/community`, con `q`, `limit`, `offset`), enlazarlas (`POST /collections/:id/save`), verlas al día y sin poder editarlas, y quitarlas (`DELETE /collections/:id/save`).
- `POST /words/enrich` es todo o nada también en producción: si falla un paso posterior, no quedan palabras sueltas.

## Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 162 OK, 0 fallos; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → 12 pasos OK, `ESCENARIO OK`.
- Sondeo manual con la app en memoria: comodines `%` y `_` en `q` escapados (no devuelven todo), mayúsculas y espacios, `limit`/`offset` raros (400 donde toca), guardar dos veces (200/200), guardar la propia (400 `OWN_COLLECTION`), A no puede editar la enlazada (404), quitar dos veces (200/404), id no UUID (400), el autor borra la colección y desaparece de la lista de A, `POST /words/enrich` de un verbo con preposiciones → 200.
- Revisión de código de T020: un único `createTransactionRunner` en `src/lib/transaction.ts`, usado por `src/lib/client.ts` y por el cliente PGlite de los tests; sin cambios de esquema ni rutas.

## Notas
- Ningún navegador aplica (API REST); la herramienta Playwright no conectó, se probó por HTTP en memoria. Sin capturas: no hay nada visual.
- Los tests de T020 corren sobre PGlite; el camino de postgres-js con una base real solo se comprueba en tu máquina.

## Notas por criterio
- Funcionalidad: pasa — AC-COM-01..13 y F047 comprobados por tests, escenario y sondeo.
- Profundidad: pasa — búsqueda, paginación, idempotencia, errores y lectura por referencia como dice `specs/comunidad.md`.
- Experiencia: pasa — respuestas `{ message, data }` / `{ message, code }` coherentes y descritas en el contrato.
- Calidad del código: pasa — router → controller → service, sin SQL en controladores, lógica de transacción compartida, tests significativos.

## Resultado: EVAL_PASS

## Qué necesito de ti
- P2 no tiene features `byCarlos`. Siguen abiertos N001, N003, N004, N005 y N006 en el panel.
- Opcional: con tu base real, `POST /words/enrich` de un verbo nuevo para confirmar el savepoint en postgres-js.
