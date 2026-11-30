# Evaluación P1 · Seguridad y contrato (2026-12-01 00:35)

**Resultado: NO APRUEBA** por un solo fallo de contrato (AC-CONTRATO-02). Todo lo de seguridad de colecciones funciona.

## Lo que ya se puede hacer
- `DELETE /collections/erase-word` sobre una colección ajena o inexistente responde 404 (mismo cuerpo que `DELETE /collections/:id`) sin borrar nada; el autor borra la palabra (200) y una palabra que no está da 404.
- PATCH, DELETE y POST `/:id/words` sobre colección ajena: 404 sin cambios. Lectura ajena con `owner: false` y `by-collections`.
- `GET /collections` trae `authorName` (propio y del autor en las enlazadas); al borrar la colección desaparece el enlace.
- `contract/openapi.json`: OpenAPI 3.1, las 22 rutas de la app, `x-api-key` donde toca, 21 esquemas compartidos con `$ref` que resuelven, forma agrupada de `by-collections` completa. No se sirve por HTTP.

## Verificación ejecutada
- `bun run typecheck` → 0 · `bun test` (sin DATABASE_URL) → 129 OK · `bun run contract --check` → 0 · `./init.sh` → SMOKE OK · `bun run escenario` → ESCENARIO OK.
- Script propio con `app.request()` sobre PGlite (validando cada respuesta contra el contrato): 18 comprobaciones OK, 0 fallos.

## Lo que falla
- **AC-CONTRATO-02 (F026)**: si cambio un esquema compartido (probé `authorName` de `CollectionSummary` a número) y no regenero, `--check` sale con 1 pero solo dice `components: differs`, sin nombrar la ruta (`GET /collections`). El test solo prueba un esquema en línea (`GET /health`). Tarea nueva **T019**.

## Notas (no suspenden)
- `POST /collections/:id/words` con un id de palabra que no existe responde 500 (ya era así y está declarado en el contrato).
- Siguen abiertas N005 (JSON vacío → 500) y N006 (códigos distintos en PATCH y DELETE).

## Notas por criterio
| Criterio | Nota | Motivo |
|---|---|---|
| Funcionalidad | pasa | Propiedad de colecciones y `authorName` funcionan de punta a punta. |
| Profundidad | **no pasa** | `--check` no nombra la ruta cuando cambia un esquema compartido (la mayoría). |
| Experiencia | pasa | Respuestas homogéneas `{message, data}` / `{message, code}`, contrato legible y estable. |
| Calidad de código | pasa | Capas respetadas, sin SQL en controladores, tests validados contra el contrato. |

## Qué necesito de ti
- Nada nuevo para P1. Siguen pendientes tus decisiones N001–N006 en el panel.

No hay capturas: es una API sin interfaz.
