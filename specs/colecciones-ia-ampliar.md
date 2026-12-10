# Ampliar una colección con IA

## Propósito
En vez de crear colecciones muy grandes de una vez, el usuario amplía una colección suya por tandas de 10, 20 o 30 palabras. La IA conoce el título, la descripción y las palabras que ya tiene la colección, y añade palabras nuevas del mismo tema. Cada tanda es una llamada pequeña y fiable y gasta una unidad de la cuota `collections`.

## Comportamiento
- `POST /ai/collections/:id/expand` (`specs/api-v2.md`): valida `size` (10, 20 o 30) y `hint` (opcional, 3–120 caracteres o `null`); la colección debe existir y ser del usuario (si no, 404 `NOT_FOUND`, como cualquier escritura en una colección ajena); comprueba el freno global (503) y gasta cuota `collections` (429). Encola un trabajo `kind: "expand"` con `user_id`, `collectionId`, `size` y `hint`, y responde 202 con su `jobId`. El trabajo guarda `collectionId` desde que se acepta.
- **Trabajo `expand`** (handler en la cola de `specs/ia-control.md`, mismo patrón que `collection`):
  1. Lee la colección: título, descripción y los lemas de sus sentidos (sin repetir, hasta `EXPAND_MAX_LEMMAS` = 500, los más recientes si hay más).
  2. Una llamada a la IA con un prompt propio (`src/ai/prompts/expand.ts`) que reutiliza las reglas y el esquema de entradas de crear colección (`specs/colecciones-ia.md`) y pide `size × 1,3` lexemas (redondeado hacia arriba) **nuevos**, del mismo tema que el título, la descripción y las palabras existentes, cada uno con solo el sentido que encaja. La lista de lemas existentes va en el prompt con la orden de no repetirlos. Si hay `hint`, la ampliación sigue esa pista («más verbos», «para hablar con el casero»), dentro del tema de la colección.
  3. Valida cada entrada por separado (`src/ai/validate/lexeme.ts`); las que no pasan se descartan, sin reintento.
  4. Guarda sin duplicar (lexemas existentes reutilizados, sentidos nuevos añadidos globales).
  5. Quita los sentidos que ya están en esta colección y los que el usuario tiene en otras colecciones propias; se queda con los `size` primeros en el orden de la IA.
  6. Los añade a la colección con `addedAt` del momento (llama al gancho `onSensesAdded`, que encola sus frases) y guarda `addedCount` en el resultado.
  - Si no queda ningún sentido nuevo, el trabajo termina `done` con `addedCount: 0` (la cuota no se devuelve: la IA sí se usó).
  - Si la IA falla de forma definitiva, `failed` con `error: "AI_FAILED"`.
  - Idempotente: si el trabajo se repite tras haber añadido (servicio dormido a mitad), no añade otra tanda.
  - Si la colección se borra mientras el trabajo espera, termina `failed` con `error: "AI_FAILED"` sin gastar IA.
- `GET /ai/jobs/:id`: `AiJob` con `kind`, `collectionId` y `addedCount` (`specs/api-v2.md`); el trabajo `collection` también rellena `addedCount` al terminar.
- Contrato: la ruta nueva y `AiJob` ampliado en `src/contract/`, validados con los ejemplos `ai-expand-accepted.json`, `ai-job-expand-done.json`, `ai-job-done.json` y `ai-job-running.json`.

## Datos
- `EXPAND_MAX_LEMMAS` en `src/ai/config.ts`. Sin tablas nuevas (`ai_jobs` guarda `kind`, `payload` y `result`).

## Interfaz
- `POST /ai/collections/:id/expand`; `GET /ai/jobs/:id` con `addedCount`.

## Criterios de aceptación
- AC-AMPLIAR-01: `POST /ai/collections/:id/expand` con `size: 10` y `hint: null` sobre una colección propia responde 202 con `jobId`; con `size: 15`, con una `hint` de 2 caracteres o de 121, responde 400 (verify: test)
- AC-AMPLIAR-02: sobre una colección de otro usuario o inexistente responde 404 `NOT_FOUND` y no encola nada ni gasta cuota (verify: test)
- AC-AMPLIAR-03: el prompt enviado contiene el título, la descripción, los lemas que ya tiene la colección y la pista cuando la hay (verify: test)
- AC-AMPLIAR-04: con el Gemini falso devolviendo 13 entradas válidas, 3 de ellas ya en la colección, el trabajo añade 10 sentidos nuevos y termina `done` con `addedCount: 10` y el `collectionId` de la colección (verify: test)
- AC-AMPLIAR-05: si todas las entradas ya estaban en la colección o en otras colecciones propias, termina `done` con `addedCount: 0` y la colección no cambia (verify: test)
- AC-AMPLIAR-06: los sentidos añadidos encolan su generación de frases como al añadirlos a mano (verify: test)
- AC-AMPLIAR-07: repetir el trabajo tras haber añadido (simulando que Render se durmió) no añade una segunda tanda (verify: test)
- AC-AMPLIAR-08: con la cuota `collections` agotada responde 429 y con el freno global 503, sin encolar; crear y ampliar comparten la misma cuota (verify: test)
- AC-AMPLIAR-09: `GET /ai/jobs/:id` de un trabajo `collection` terminado incluye `addedCount`, y uno en curso `addedCount: null`, con las claves de los ejemplos (verify: test)
- AC-AMPLIAR-10: con una colección de 600 lemas, el prompt lleva solo los 500 más recientes (verify: test)
- AC-AMPLIAR-11: el escenario automático amplía la colección creada con IA en 10 palabras (Gemini falso) y la lee con los 10 sentidos nuevos (verify: eval)

## Fuera de alcance
- Ampliar colecciones enlazadas de Comunidad.
- Tamaños distintos de 10, 20 y 30.
