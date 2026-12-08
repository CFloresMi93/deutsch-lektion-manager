# Control de IA: cuotas, freno global, caché, cola y mantenimiento

## Propósito
Todas las funciones con IA comparten el cupo gratuito de Gemini, que es por proyecto y se reinicia a medianoche del Pacífico. El backend corre en Render gratuito (se duerme tras 15 min sin peticiones y tarda ~1 min en despertar) y la base de datos en Neon gratuito (1 GB, se suspende tras 5 min sin consultas). Esta pieza común reparte el cupo, avisa cuando se agota, evita repetir llamadas, ejecuta trabajos largos sin perderlos y mantiene la base de datos dentro de su tamaño.

## Comportamiento
- **Módulo `src/ai/`**: cliente con `executeWithFallback` (el de hoy, movido), `models.ts` (listas por función), `prompts/`, `schemas/`, `validate/`, `quota.ts`, `cache.ts`, `jobs/`.
- **Cuotas por usuario y día** (`ai_usage`: `user_id`, `day` (fecha del Pacífico), `function`, `count`):
  - `chat` 100, `collections` 50, `rework` 50 (constantes con nombre en `src/ai/config.ts`).
  - Se cuenta antes de llamar a la IA y solo cuando la respuesta no sale de caché. Si la llamada falla por error del servidor o de la IA, se devuelve la unidad.
  - Al superarla: 429 `QUOTA_EXCEEDED`.
  - El enriquecimiento del diccionario y la generación de frases no tienen cuota por usuario.
- **Freno global:** cuando `executeWithFallback` agota todos los modelos de la lista por límite de cuota diaria (429 `RESOURCE_EXHAUSTED` en todos), se marca «IA no disponible» hasta el siguiente reinicio (medianoche del Pacífico), guardado en base de datos (sobrevive a reinicios). Mientras dura, toda ruta que necesite IA responde 503 `AI_UNAVAILABLE` sin llamar a Gemini, y los trabajos se aplazan a esa hora. `GET /ai/quota` y `GET /status` lo muestran (`available: false`).
- **Caché global** (`ai_cache`: `key` (hash), `function`, `response` jsonb, `hits`, `last_used_at`, `created_at`): para chat y revisión (`specs/minichat.md`, `specs/frases.md`). Máximo `AI_CACHE_MAX_ROWS` = 20 000; el mantenimiento borra las menos usadas por encima del máximo.
- **Cola de trabajos en PostgreSQL** (`ai_jobs`: `id`, `user_id` (nullable), `kind`, `status` (`queued`/`running`/`done`/`failed`), `payload` jsonb, `result` jsonb, `attempts`, `locked_until`, `run_after`, `error`, `created_at`, `updated_at`):
  - Un trabajador dentro del proceso web, **sin sondeo continuo**: se despierta al encolar y al arrancar el servidor; toma trabajos de uno en uno (`SELECT … FOR UPDATE SKIP LOCKED` sobre `status = 'queued' AND run_after <= now()`, o `running` con `locked_until` vencido); los marca `running` con `locked_until = now() + 5 min`; al terminar, `done` o vuelve a `queued` con `run_after` creciente (30 s, 2 min, 10 min) hasta 3 intentos, y después `failed` con `error`.
  - Cuando la cola queda vacía, el trabajador se para. Si quedan trabajos con `run_after` futuro, programa un único temporizador para el más próximo. Nunca consulta la base de datos en bucle.
  - Con el freno global activo, los trabajos que necesitan IA vuelven a `queued` con `run_after` = reinicio de la cuota, sin gastar intento.
  - Cada tipo de trabajo es idempotente (repetirlo no duplica nada) y se registra en un mapa `kind → handler`; añadir un tipo no exige tocar el trabajador.
  - Si el servicio se apaga a mitad, el trabajo vuelve a tomarse al despertar (su `locked_until` habrá vencido).
- **Mantenimiento sin cron:** al arrancar, si `maintenance_runs` indica que la última fue hace más de 24 h, se ejecuta (en segundo plano, sin retrasar el arranque): borra `ai_usage` y `ai_jobs` terminados de más de 7 días, recorta `ai_cache` a su máximo y llama a los ganchos de limpieza que registren otras specs (frases huérfanas, `specs/frases.md`). Guarda la ejecución en `maintenance_runs`.
- **Tamaño de la base de datos:** `pg_database_size(current_database())`, con límite `DB_LIMIT_BYTES` = 1 GB (constante). `GET /status` lo muestra; `src/ai/` expone `isDatabaseNearLimit()` (uso ≥ `DB_GENERATION_STOP_RATIO` = 0,70) para que la generación de frases se frene.
- **`/health`** sigue sin consultar la base de datos (sirve a la app para despertar Render sin despertar Neon).
- **Rutas:** `GET /ai/quota` (`specs/api-v2.md`).

## Datos
- Constantes en `src/ai/config.ts`: cuotas, `AI_CACHE_MAX_ROWS`, `DB_LIMIT_BYTES`, `DB_GENERATION_STOP_RATIO`, tiempos de bloqueo y reintento.
- Migración con `ai_usage`, `ai_cache`, `ai_jobs`, `maintenance_runs` y el estado del freno global.

## Interfaz
- `GET /ai/quota`, `GET /status` ampliado.

## Criterios de aceptación
- AC-IA-01: tras 100 respuestas de chat no cacheadas, la petición 101 del mismo usuario responde 429 `QUOTA_EXCEEDED` sin llamar a Gemini; otro usuario sigue pudiendo (verify: test)
- AC-IA-02: una respuesta de caché no suma cuota; una llamada que falla con error del servidor no la gasta (verify: test)
- AC-IA-03: `GET /ai/quota` devuelve la forma de `ai-quota.json` con los usos reales y `resetsAt` igual a la siguiente medianoche de `America/Los_Angeles` en UTC (verify: test)
- AC-IA-04: si el Gemini falso responde `RESOURCE_EXHAUSTED` en todos los modelos, la siguiente petición con IA responde 503 `AI_UNAVAILABLE` sin llamar a Gemini, `GET /ai/quota` y `GET /status` dicen `available: false`, y tras simular el paso de la medianoche del Pacífico vuelve a estar disponible (verify: test)
- AC-IA-05: un trabajo encolado se ejecuta sin que nadie lo pida de nuevo; con el trabajador parado (cola vacía) no se hace ninguna consulta a `ai_jobs` durante 10 s de reloj simulado (verify: test)
- AC-IA-06: un trabajo cuyo handler falla dos veces y acierta a la tercera termina `done` con `attempts = 3`; uno que falla tres veces queda `failed` con su `error` (verify: test)
- AC-IA-07: un trabajo `running` con `locked_until` vencido (simula que Render se durmió a mitad) se vuelve a tomar al arrancar el trabajador y termina `done` sin duplicar su resultado (verify: test)
- AC-IA-08: con el freno global activo, un trabajo con IA vuelve a `queued` con `run_after` en el reinicio de la cuota y sin sumar intento (verify: test)
- AC-IA-09: al arrancar con `maintenance_runs` de hace 25 h, se borran `ai_usage` y `ai_jobs` terminados de más de 7 días y `ai_cache` queda en su máximo; con la última de hace 1 h no se ejecuta (verify: test)
- AC-IA-10: `GET /status` incluye `database.sizeBytes`, `database.limitBytes`, `database.usage` y `ai.available`; `GET /health` responde sin ninguna consulta a la base de datos (verify: test)
- AC-IA-11: todas las llamadas a Gemini pasan por `src/ai/` (un test busca usos de `@google/genai` fuera de ese módulo y falla si los hay) (verify: test)

## Fuera de alcance
- Pings programados o cron externos para mantener Render despierto.
- Panel de administración de cuotas.
