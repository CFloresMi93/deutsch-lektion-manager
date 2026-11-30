# Progreso del bucle

## 2026-11-30 — Iteración 1 (init)

### Cambios
- Leídas todas las specs (`00-vision`, `01-architecture`, `02-roadmap`, `colecciones`, `comunidad`, `contrato`, `pruebas`) y el código actual (Hono + Drizzle + postgres-js, sin tests ni typecheck).
- `features.json`: 46 funcionalidades (P0: 14, P1: 18, P2: 14), todas `passes: false`. Ninguna se marca como hecha: ningún criterio se cumple aún (no hay tests, contrato ni comunidad).
- `plan.json`: 3 fases (P0 Cimientos, P1 Seguridad y contrato, P2 Comunidad) y 18 tareas (T001–T018) que cubren todas las funcionalidades.
- `CLAUDE.md` con estructura, comandos, convenciones y aprendizajes.
- `init.sh`: comprueba bun, instala dependencias, ejecuta typecheck y `contract --check` cuando existan, y pide `/health` a la app (con `scripts/smoke.ts` sobre PGlite cuando T008 lo cree).
- `.gitignore`: añadido `.env*`.

### Verificación
- `./init.sh` sale con 0: `GET /health -> 200 {"status":"ok"}`.

### Spec issues
- `01-architecture.md` afirma que `.gitignore` ignora `drizzle/`, pero la línea es `drizzle/# Logs` y no ignora nada; las migraciones están versionadas. Se deja así (N001).

### Notas para la siguiente iteración
- Hay que poner `ENV=PROD` (o `DEV`) al importar la app: con el `LOC` por defecto, el logger usa `pino-pretty`, que no está instalado, y falla.
- Empezar por T001 (typecheck y dependencias de desarrollo aprobadas).

## 2026-11-30 — Iteración 2 (build T001)

### Cambios
- `package.json`: script `typecheck` (`tsc --noEmit`); `typescript` ^5.9.3 pasa de peerDependency a devDependency; añadido `@electric-sql/pglite` ^0.6.1 (devDependency aprobada). `bun.lock` actualizado.
- No hubo errores de tipos que corregir: el código ya compila con el `tsconfig.json` estricto actual.

### Verificación
- `bun run typecheck` → exit 0. `./init.sh` → OK typecheck, `GET /health -> 200`, SMOKE OK.
- PGlite en memoria importa y responde a `select 1`.
- `bun test`: aún no hay archivos de test (los añaden las siguientes tareas de P0).

### Notas para la siguiente iteración
- `bun test` sin archivos de test sale con error; no es un fallo hasta que exista la primera suite.

## 2026-11-30 — Iteración 3 (build T002)

### Cambios
- `bunfig.toml` con preload `tests/preload.ts`: fuerza `ENV=PROD`, `DATABASE_URL` a un puerto cerrado y `GEMINI_API_KEY=test` (pisa lo que Bun cargue de un `.env`) y sustituye `src/lib/client.ts` con `mock.module` por `tests/support/pglite-client.ts`.
- `tests/support/pglite-client.ts`: `db` (proxy con `AsyncLocalStorage`, igual que producción) y `runInTransaction` sobre PGlite en memoria con `pg_trgm`; migraciones de `drizzle/` aplicadas a una plantilla y `useFreshDatabase()` clona la plantilla para tener una base limpia. `uuidv7()` de reserva solo si PGlite no la trae (la 0.6.1 sí la trae).
- Tests: `tests/db.test.ts` (tablas, migraciones, UUID, pg_trgm, rollback, `/status` sobre PGlite) y `tests/production-client.test.ts` (lanza `index.ts` en subproceso).
- `init.sh`: ahora falla de verdad si falla el typecheck o el `contract --check`.

### Verificación
- `env -u DATABASE_URL bun test` → 10 pass. `bun run typecheck` → 0. `./init.sh` → SMOKE OK.

### Notas para la siguiente iteración
- En los tests, `db.execute()` devuelve el formato de PGlite (`{ rows }`), no el array de postgres-js; los tipos siguen siendo los de postgres-js.
- Para base limpia por archivo: `beforeAll(() => useFreshDatabase())` de `tests/support/pglite-client.ts`.
