# Arquitectura

## Stack
- Runtime: Bun, TypeScript en modo estricto.
- Servidor: Hono con `@hono/zod-validator` y Zod 4 (lo que ya usa el repo).
- Base de datos: PostgreSQL con Drizzle ORM y `postgres-js` en producción y en el desarrollo de Carlos (sin cambios). PGlite en memoria solo en los tests.
- IA: Gemini con `@google/genai` (sin cambios); en los tests, un cliente falso.
- Tests: `bun test`.

## Carril
- máquina: servidor-wsl (el bucle lo construye y lo prueba en el Ubuntu WSL del servidor, en `~/proyectos/deutsch-lektion-manager`)
- repositorio: CFloresMi93/deutsch-lektion-manager

## Módulos y fronteras
Se mantiene la estructura actual:
- `index.ts`: arranque (migraciones y `Bun.serve`). No cambia.
- `src/app.ts`: la app Hono con sus routers.
- `src/routers/`, `src/controllers/`, `src/services/`, `src/validators/`, `src/middlewares/`, `src/lib/`, `src/db/`: como hoy. Los controllers validan y responden; los services hablan con la base de datos; nada de SQL en los controllers.
- `src/contract/` (nuevo): el registro de rutas del contrato y los esquemas Zod de las respuestas (`specs/contrato.md`). Lo usan el generador y los tests; el servidor no lo sirve.
- `contract/openapi.json` (nuevo): el contrato generado, en el repo.
- `tests/` (nuevo): tests de `bun test` con su preparación común (`specs/pruebas.md`).
- `src/ai/` (desde P3/P4): todo lo que habla con Gemini (cliente con `executeWithFallback`, `models.ts`, `config.ts`, `prompts/`, `schemas/`, `validate/`, `quota.ts`, `cache.ts`, `jobs/`). Ningún otro módulo importa `@google/genai`.
- `src/db/seed/` (P3): clases cerradas como datos.
- `specs/api-v2.md` y `specs/ejemplos-api/`: contrato compartido con la app; los tests leen los ejemplos (solo lectura).
- `evals/` (P3): casos trampa del enriquecimiento (`specs/enriquecimiento.md`), usados por los tests con el Gemini falso.
- Regla: datos, lógica y presentación separados; aquí, la «presentación» es la forma de las respuestas, que vive en los esquemas de respuesta del contrato.

## Datos y persistencia
- Producción y desarrollo: PostgreSQL de Carlos, con `DATABASE_URL` en su `.env` (el bucle nunca lo lee). Las migraciones están en `drizzle/` y las aplica `index.ts` al arrancar.
- Tests: PGlite en memoria, una base nueva por archivo de test (o por test si hace falta), con las migraciones de `drizzle/` aplicadas. `pg_trgm` se carga con la extensión de PGlite (`@electric-sql/pglite/contrib/pg_trgm`). Si la versión de PGlite no trae la función `uuidv7()` (es de PostgreSQL 18), la preparación de los tests crea antes de migrar una función SQL `uuidv7()` compatible; esa función vive solo en `tests/`, nunca en `drizzle/`.
- Hasta P2, sin cambios de esquema. **Desde P3, el esquema cambia** según `specs/modelo-datos.md` (y las tablas de `specs/ia-control.md`, `specs/correcciones.md` y `specs/frases.md` en sus fases), con migraciones generadas por drizzle-kit en `drizzle/`, en git; `index.ts` las aplica al arrancar. La migración de P3 borra las tablas de palabras y colecciones v1 (decisión de Carlos) y conserva `users` y `api_keys`.
- Entidades (v2): `users`, `api_keys`, `lexemes` con sus formas por tipo y `senses`, `collections`, `collection_items`, `user_collections_saved`, `user_overrides`, `ai_usage`, `ai_cache`, `ai_jobs`, `maintenance_runs`, `sentences` y `sentence_senses`.
- Producción: Neon gratuito (1 GB, se suspende tras 5 min sin consultas) y Render gratuito (el servicio se duerme tras 15 min sin peticiones). Nada de sondeos continuos a la base de datos ni pings programados (`specs/ia-control.md`).

## Placeholders
- Sin arte ni textos de interfaz. Los mensajes de la API siguen en inglés, como hoy.

## Skills
- `hono-app-context`: routers, controllers, services, `AppContext` y `AppError`.
- `apikey-auth`: todo lo que toque `authGuard`, `api_keys` o el login.

## Parámetros de comportamiento
- Variables de entorno validadas en `src/validators/env.ts` (sin cambios para producción). Los tests ponen valores falsos e inofensivos en su preparación (`DATABASE_URL=postgres://test@localhost/test`, `GEMINI_API_KEY=test`), nunca leen `.env`.
- Tamaño de página de la comunidad: por defecto 20, máximo 50 (`specs/comunidad.md`), como constantes con nombre en el validador.
- IA y almacenamiento (desde P4), en `src/ai/config.ts`: cuotas diarias por usuario (`chat` 100, `collections` 50, `rework` 50), `AI_CACHE_MAX_ROWS` 20 000, `DB_LIMIT_BYTES` 1 GB, `DB_GENERATION_STOP_RATIO` 0,70, `SENTENCES_MIN` 3, `SENTENCES_MAX` 6, `MAX_SENTENCES` 150 000, `SENTENCE_ROTATE_AFTER` 200, `maxOutputTokens` del chat 500, bloqueo de trabajos 5 min y reintentos 30 s / 2 min / 10 min.

## Patrones de código
- Familias con variantes en datos: los tipos de trabajo de la cola (`kind → handler`), las funciones de IA (prompt + esquema + lista de modelos + función de cuota por cada una) y las validaciones (`src/ai/validate/`), reutilizadas por enriquecimiento, correcciones, colecciones con IA y frases. Añadir una función de IA no toca el cliente ni el trabajador.
- Un único mapeador de `Lexeme`/`Sense`/`CollectionItem` para todas las rutas (aplica correcciones y visibilidad).
- Normalización de texto (minúsculas, ä→ae…, espacios, puntuación final) en una sola utilidad, usada por búsqueda, validación, caché y revisión.

## Verificación
- typecheck: `bun run typecheck` (`tsc --noEmit`; el script se añade en P0).
- tests: `bun test`.
- contrato: `bun run contract` lo regenera; `bun run contract --check` sale con 1 si `contract/openapi.json` no coincide con el código.
- smoke check: `init.sh`: `bun install`, typecheck, `bun run contract --check` y un arranque de la app Hono sobre PGlite que pide `/health` y `/status`; sale con 0 si todo responde.
- escenario automático: `bun run escenario`: sobre PGlite en memoria y sin red, siembra dos usuarios con palabras de todos los tipos, recorre colecciones y comunidad por HTTP (`app.request`) e imprime cada paso con `OK` o `FALLO`; sale con 0 solo si todos pasan.
- evaluación: el evaluador ejecuta `bun test`, `bun run escenario` y `bun run contract --check`, lee `contract/openapi.json` y hace peticiones propias con `app.request()` sobre PGlite para los criterios `eval`. No hay interfaz ni Playwright. Nunca arranca `index.ts` contra la base de datos real.

## Probar
- No aplica con `probar`: el servidor necesita el `.env` de Carlos. Carlos lo prueba en su máquina con `bun run dev:server` y la app de Unity.

## Aprobaciones
- npm, solo para desarrollo: `@electric-sql/pglite` (tests), `typescript` (ya es peer dependency; puede pasar a devDependency).
- El contrato se genera con `z.toJSONSchema` de Zod 4, que ya está instalado: sin librerías de OpenAPI.
- v2: ninguna dependencia nueva. La cola de trabajos, la caché y las cuotas se hacen con PostgreSQL y Drizzle (sin Redis, BullMQ ni pg-boss), y el hash de la caché con `Bun.hash` o `node:crypto`.
- Nada más. No se toca `docker-compose`, `.env` ni `dev.env`.

## Convenciones
- Código, identificadores, commits y mensajes de la API en inglés; specs y documentación para Carlos en español.
- Respuestas `{ message, data }` en éxito y `{ message, code }` en error, como las actuales.
- Una colección ajena responde 404 en cualquier escritura, igual que hoy `PATCH` y `DELETE /collections/:id`.
