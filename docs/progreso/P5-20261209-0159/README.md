# Evaluación de P5 — Crear colección con IA (2026-12-09)

**Resultado: APROBADA.**

## Qué se puede hacer ya
- `POST /ai/collections` con un tema («ir al médico») o un texto alemán y un tamaño (10, 20 o 30): responde 202 con `jobId` y gasta una unidad de la cuota `collections`.
- `GET /ai/jobs/:id`: el estado del trabajo (`queued`/`running`/`done`/`failed`) y, al terminar, el `collectionId` de la colección creada, con título y descripción de la IA.
- El trabajo hace una sola llamada a la IA, descarta entradas que no validan, reutiliza lexemas existentes, no repite sentidos que ya están en tus colecciones y es idempotente.

## Verificación ejecutada
- `bun run typecheck` → 0 errores; `env -u DATABASE_URL bun test` → 502 OK, 5 saltados, 0 fallos; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK (los 3 pasos de IA: trabajo `done` tras 1 llamada al Gemini falso, colección «Ir al médico» con 10 palabras).
- Pruebas propias por HTTP (app en memoria, Gemini falso): id mal formado → 400; trabajo inexistente o de otro usuario → 404; sin API key → 401; `topic` y `text` nulos, `size: "10"`, `topic` de 121 caracteres, `text` de 1501 y `topic` de solo espacios → 400; `size: 20` pide 26 entradas y crea la colección con las 13 válidas que hay; repetir el mismo tema cuando ya tienes todos los sentidos → `failed` `NO_VALID_WORDS` con la unidad devuelta; título de 90 caracteres → recortado a 60, descripción vacía → `null`; con `text` el prompt lleva el texto y pide lemas; respuesta sin forma válida → `failed` `AI_FAILED` (2 llamadas: la reintentada por esquema roto de P4) con la unidad devuelta; la cuota cuenta solo las colecciones creadas (2).
- No hay navegador (el servidor de Playwright no conectó), pero esto es una API: todo se probó por HTTP.

## Notas
- `size × 1,3` usa aritmética entera (10 → 13, 20 → 26, 30 → 39).
- Detalle menor sin criterio que lo pida: si el servicio cae durante el último intento de un trabajo, al retomarlo se marca `failed` sin devolver la unidad de cuota. No se abre tarea.

## Notas por criterio
| Criterio | Nota | Motivo |
|---|---|---|
| AC-COLIA-01 | pasa | 202 con `jobId`; 400 en todos los casos inválidos probados |
| AC-COLIA-02 | pasa | 13 entradas → 10 sentidos, título y descripción de la IA, `collectionId` en el trabajo |
| AC-COLIA-03 | pasa | 4 rotas de 13 → 9 sentidos con una sola llamada |
| AC-COLIA-04 | pasa | test y prueba propia: los sentidos ya tuyos no se repiten |
| AC-COLIA-05 | pasa | el lexema existente conserva su id y su sentido |
| AC-COLIA-06 | pasa | repetir el handler o retomar un bloqueo caducado no crea otra colección |
| AC-COLIA-07 | pasa | 429 sin encolar; 503 con el freno sin gastar |
| AC-COLIA-08 | pasa | 404 para otro usuario |
| AC-COLIA-09 | pasa | el prompt lleva el texto y pide lemas; se guarda «gehen» |
| AC-COLIA-10 | pasa | escenario en OK |
| Funcionalidad | pasa | funciona de punta a punta |
| Profundidad | pasa | cubre todo el flujo de la spec, también fallos e idempotencia |
| Experiencia | pasa | respuestas coherentes con la API v2 y su contrato |
| Calidad de código | pasa | función de IA declarada como dato, handler en el registro, reglas del prompt compartidas con el enriquecimiento, sin SQL en controladores; tests con significado |

## Qué necesito de ti
- Nada en esta fase.
