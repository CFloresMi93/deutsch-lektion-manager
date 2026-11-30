# Evaluación P2 (Comunidad) — 2026-12-01

## Qué se puede hacer ya
- `GET /collections/community`: listar y buscar (`q` en nombre o descripción, sin distinguir mayúsculas) las colecciones de los demás, paginadas (`limit` 1–50, `offset`), con `authorName`, `wordCount` y `saved`.
- `POST /collections/:id/save`: enlazar una colección ajena (idempotente; 400 `OWN_COLLECTION` si es tuya; 404 si no existe).
- `DELETE /collections/:id/save`: quitar el enlace sin tocar la colección ni sus palabras (404 si no estaba enlazada).
- La colección enlazada se lee siempre al día y no se puede editar (404 en PATCH, DELETE, añadir o quitar palabras).
- El escenario automático (`bun run escenario`) recorre la demo de P2: buscar, enlazar, ver con `owner: false` y quitar. Salida en `escenario.txt`.

## Verificación ejecutada
- `bun run typecheck` → 0 errores. `bun test` → 156 OK, 0 fallos. `bun run contract --check` → al día. `./init.sh` → SMOKE OK. `bun run escenario` → ESCENARIO OK (12 pasos).
- Sondeo a mano con la app en memoria (`sondeo-manual.txt`): `q=%` y `q=_` no actúan como comodines; `q=OKTO` encuentra «Jerga del Oktoberfest»; `limit=abc`, `limit=1.5` y `limit=` → 400; `offset` mayor que el total → página vacía con `total` correcto; guardar la propia → 400 `OWN_COLLECTION`; quitar dos veces o un id inexistente → 404; si el autor borra la colección, desaparece de `GET /collections` del que la enlazó; sin `x-api-key` → 401.
- Es un backend sin interfaz: no hay capturas; la evidencia es la salida del escenario y del sondeo.

## Qué falla
- Nada en P2.

## Notas
- Fuera de P2 y ya conocido: crear una colección con `description: null` responde 400 (el validador pide texto u omitirlo) y el 401 de `authGuard` tiene el mensaje en español. No cambian el resultado.

## Notas por criterio
| Criterio | Resultado | Motivo |
|---|---|---|
| Funcionalidad | Pasa | Las tres rutas funcionan de punta a punta en tests, escenario y sondeo. |
| Profundidad | Pasa | AC-COM-01..13 cubiertos tal como los pide la spec (orden, total, `saved`, idempotencia, lectura al día). |
| Experiencia | Pasa | Respuestas `{ message, data }` / `{ message, code }` coherentes; contrato con las tres rutas. |
| Calidad de código | Pasa | Router → controller → service sin SQL en controllers; rutas estáticas antes de `/:id`; `ILIKE` con comodines escapados; tests por criterio usando `apiRequest()`. |

## Qué necesito de ti
- P2 no tiene features `byCarlos`. Siguen abiertos los pendientes N001–N006 de fases anteriores.
