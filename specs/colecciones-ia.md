# Crear colección con IA

## Propósito
El usuario describe en pocas palabras qué quiere aprender (o pega un texto alemán) y recibe una colección lista, con palabras completas y bien descritas, creada con una sola llamada a la IA.

## Comportamiento
- `POST /ai/collections` (`specs/api-v2.md`): valida (exactamente uno de `topic` y `text`; `size` 10, 20 o 30), comprueba el freno global (503) y gasta cuota `collections` (429). Encola un trabajo `kind: "collection"` con `user_id` y responde 202 con su `jobId`.
- **Trabajo `collection`** (handler en la cola de `specs/ia-control.md`):
  1. Una llamada a la IA con un prompt propio (`src/ai/prompts/collection.ts`) que reutiliza las reglas y el esquema de entradas del enriquecimiento (`specs/enriquecimiento.md`) y pide: `title` (≤ 60 caracteres, español), `description` (≤ 160, español) y `size × 1,3` lexemas redondeado hacia arriba, cada uno con **solo el sentido que encaja con el tema** (más los datos gramáticos del lexema). Con `topic`, palabras útiles para ese tema según lo que el usuario escriba (si dice «verbos para…», solo verbos). Con `text`, el vocabulario del texto (lemas, no formas), priorizando las palabras con más contenido.
  2. Valida cada entrada por separado (`src/ai/validate/lexeme.ts`); las que no pasan se descartan (sin reintento, para no gastar más llamadas).
  3. Guarda sin duplicar (mismo criterio que el enriquecimiento: lexemas existentes reutilizados, sentidos nuevos añadidos globales).
  4. Quita los sentidos que el usuario ya tiene en alguna de sus colecciones propias y se queda con los `size` primeros en el orden de la IA (si quedan menos, con los que haya, mínimo 1).
  5. Crea la colección del usuario con `title` y `description` y añade los sentidos en ese orden (llama al gancho `onSensesAdded`).
  6. Guarda `collectionId` en el resultado del trabajo.
  - Si la IA no devuelve ninguna entrada válida, el trabajo termina `failed` con `error: "NO_VALID_WORDS"` y no crea colección (la app muestra el texto en español). Otros fallos definitivos: `error: "AI_FAILED"`.
  - Idempotente: si el trabajo se repite tras haber creado la colección (servicio dormido a mitad), no crea otra.
- `GET /ai/jobs/:id`: el estado del trabajo del usuario (`AiJob`); de otro usuario, 404.

## Datos
- Ejemplos `ai-collection-accepted.json`, `ai-job-running.json`, `ai-job-done.json`, `error-quota.json`, `error-ai-unavailable.json`.

## Interfaz
- Rutas de `specs/api-v2.md`, «IA».

## Criterios de aceptación
- AC-COLIA-01: `POST /ai/collections` con `topic: "ir al médico"` y `size: 10` responde 202 con `jobId`; sin `topic` ni `text`, con los dos, o con `size: 15`, responde 400 (verify: test)
- AC-COLIA-02: con el Gemini falso devolviendo 13 entradas válidas, el trabajo termina `done` y crea una colección del usuario con el título y la descripción de la IA y exactamente 10 sentidos; `GET /ai/jobs/:id` devuelve su `collectionId` (verify: test)
- AC-COLIA-03: si 4 de las 13 entradas no pasan la validación, se descartan y la colección tiene 9 sentidos (los válidos), sin reintentos a la IA (una sola llamada registrada) (verify: test)
- AC-COLIA-04: los sentidos que el usuario ya tenía en otra colección propia no se repiten en la nueva (verify: test)
- AC-COLIA-05: un lexema que ya existía se reutiliza (mismo `id`) y no se duplica (verify: test)
- AC-COLIA-06: si el trabajo se ejecuta dos veces (simulando que el servicio se durmió tras crear la colección), solo existe una colección (verify: test)
- AC-COLIA-07: con la cuota `collections` agotada responde 429 y no encola nada; con el freno global, 503 (verify: test)
- AC-COLIA-08: `GET /ai/jobs/:id` de otro usuario responde 404 (verify: test)
- AC-COLIA-09: con `text` (un párrafo alemán de 80 palabras), el prompt enviado contiene el texto y pide lemas; el resultado guarda lemas (p. ej. «gehen» y no «ging») cuando la IA falsa los devuelve así (verify: test)
- AC-COLIA-10: el escenario automático crea una colección con IA (Gemini falso), espera a que el trabajo termine y la lee con `GET /collections/:id` (verify: eval)

## Fuera de alcance
- Borrador editable antes de crear la colección (se edita después como cualquier otra).
- Niveles (A1, B1…).
