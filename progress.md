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

## 2026-12-01 — Iteración 4 (build T003)

### Cambios
- `tests/support/fake-gemini.ts`: Gemini falso. `tests/preload.ts` sustituye `@google/genai` con `mock.module` (clase `GoogleGenAI` cuyo `models.generateContent` devuelve una respuesta fija y registra la llamada en `fakeGemini.calls`; `respondWith()` cambia la respuesta por test, `reset()` la restaura). También envuelve `fetch`: cualquier petición a `generativelanguage.googleapis.com` o `aiplatform.googleapis.com` falla y suma `fakeGemini.realRequests`. `src/services/ai.service.ts` no cambia.
- `tests/support/auth.ts`: `createUserWithApiKey()` crea usuario + API key directamente en la base (sin prueba de trabajo). T004 puede ampliarlo.
- `tests/support/pglite-client.ts`: `runInTransaction` anidado pasa a savepoint (se bloqueaba con la única conexión de PGlite).
- Tests: `tests/isolation.test.ts` (AC-PRUEBAS-02) y `tests/api/ai.test.ts` (AC-PRUEBAS-08 más 400/401 y 404 sin entradas).

### Verificación
- `bun test tests/isolation.test.ts tests/api/ai.test.ts` → 10 OK. `env -u DATABASE_URL bun test` → 20 OK. `bun run typecheck` → 0. `./init.sh` → SMOKE OK.

### Needs Carlos
- N002: en producción, el `runInTransaction` anidado de `/words/enrich` abre otra transacción en otra conexión y confirma por su cuenta (no es atómico). ¿Lo cambiamos para que reutilice la transacción activa?

### Notas para la siguiente iteración
- En tests, `fakeGemini.reset()` en `beforeEach` si el archivo cuenta llamadas; la respuesta por defecto es `warten` (verbo con `auf`) + `Warten` (sustantivo).
- Las respuestas de `/words/enrich` agrupan por categoría (`data.words.verbs`, `nouns`...) y las filas no llevan `type`.

## 2026-12-01 — Iteración 4 (build T004)

### Cambios
- `tests/fixtures/words.ts`: 17 palabras alemanas reales con significados en español (Bahnhof, Student, Straßenbahn, Milch sin plural «-», Haus, Fenster; sprechen, anrufen, interessieren + für, fahren con sein; für, mit, in; schnell, gut; weil; heute) y `SEED_COUNTS_BY_TYPE`.
- `tests/support/seed.ts`: `seedWords()` (usa `wordsService.insertRaw` y añade `verb_prepositions`; devuelve ids por palabra) y `createCollection(userId, name, wordIds)`.
- `tests/support/auth.ts`: `createUser()` con contraseña conocida (`TEST_PASSWORD`); `createUserWithApiKey()` ahora devuelve también email y contraseña.
- `src/services/words.service.ts`: la búsqueda pasa de prefijo a «contiene» (`%q%`), manteniendo primero los prefijos (D007, N003).
- Tests: `tests/fixtures.test.ts`, `tests/api/words.test.ts` (AC-PRUEBAS-05), `tests/api/users.test.ts` (AC-PRUEBAS-06, más 400/401 y rotación de key).

### Verificación
- Los 3 archivos de la tarea → 17 OK. `env -u DATABASE_URL bun test` → 37 OK. `bun run typecheck` → 0. `./init.sh` → SMOKE OK.

### Needs Carlos
- N003: `/words/search` ahora encuentra también coincidencias en mitad de palabra (lo pide AC-PRUEBAS-05). Comprobar en la app.

### Notas para la siguiente iteración
- `authGuard` responde con mensajes en español y sin `code`; no lo he tocado (fuera de T004).
- Para tests con vocabulario: `beforeAll(async () => { await useFreshDatabase(); ids = await seedWords(); })`.

## 2026-12-01 — Iteración 5 (build T005)

### Cambios
- `src/services/pow.service.ts`: `PowService` se exporta y lleva `difficulty` y `ttlMs` en la instancia (constructor con valores por defecto `DIFFICULTY = 5` y 5 minutos). Producción no cambia de comportamiento; los tests bajan la dificultad sobre `powService` y la restauran (D008).
- `tests/api/register.test.ts` (AC-PRUEBAS-07): reto con dificultad 2, registro válido (201, usuario + key que funciona en `/collections`), solución inválida, nonce desconocido, reto reutilizado y caducado (401 con su `code`, sin crear usuario) y cuerpo sin campos PoW (400).

### Verificación
- `bun test tests/api/register.test.ts` → 8 OK. `env -u DATABASE_URL bun test` → 45 OK. `bun run typecheck` → 0. `./init.sh` → SMOKE OK.

### Notas para la siguiente iteración
- Para registrar usuarios por la API en tests: `powService.difficulty = 2` en `beforeAll` y restaurar en `afterAll` (ver `tests/api/register.test.ts`, funciones `solve()`).

## 2026-12-01 — Iteración 6 (build T006)

### Cambios
- `tests/support/route-cases.ts`: tabla con un caso por ruta de `/health`, `/status`, `/users/*` y `/words/*`: petición válida con su estado 2xx (y comprobación de datos donde aporta) y petición inválida que da 400. Incluye `call()` y `solvePow()`.
- `tests/api/routes.test.ts` (AC-PRUEBAS-09): ejecuta todos los casos y comprueba que los casos más `PENDING_ROUTES` coinciden exactamente con `app.routes` (sin las entradas `ALL` de middleware). `PENDING_ROUTES` lista solo las 10 rutas de colecciones e IA, que cubre T007 (D009).

### Verificación
- `bun test tests/api/routes.test.ts` → 24 OK. `env -u DATABASE_URL bun test` → 69 OK. `bun run typecheck` → 0. `./init.sh` → SMOKE OK.
- F009 sigue en `false`: se cumplirá cuando T007 cubra las rutas pendientes y vacíe `PENDING_ROUTES`.

### Spec issues
- N004: `GET /health` y `POST /users/pow/challenge` no leen ninguna entrada, así que no pueden dar un 400 de validación; tienen solo su caso 2xx y el test lo exige explícitamente.

### Notas para la siguiente iteración
- T007: añadir los casos de `/collections/*`, `/words/enrich` y `/ai/enrich-word` a `ROUTE_CASES` y quitar cada ruta de `PENDING_ROUTES`; el test falla si sobra o falta alguna.

## 2026-12-01 — Iteración 7 (build T007)

### Cambios
- `tests/support/route-cases.ts`: casos 2xx y 400 para las 8 rutas de `/collections` (cada caso crea su propia colección) y para `POST /words/enrich` y `POST /ai/enrich-word` (con el Gemini falso). Se elimina `PENDING_ROUTES`.
- `tests/api/routes.test.ts`: la tabla de casos debe coincidir exactamente con `app.routes`. `GET /collections` no lee ninguna entrada y, como `/health` y `/users/pow/challenge`, solo tiene caso 2xx (D010; amplía N004).

### Verificación
- `bun test tests/api` → 66 OK. `env -u DATABASE_URL bun test` → 88 OK. `bun run typecheck` → 0. `./init.sh` → SMOKE OK. F009 pasa a `true`.

### Notas para la siguiente iteración
- `DELETE /collections/erase-word` no comprueba que la colección sea del usuario (el servicio borra sin `userId`); lo cubre la tarea ya planificada «Comprobación de autor en erase-word».

## 2026-12-01 — Iteración 8 (build T008)

### Cambios
- `scripts/support/offline-app.ts`: carga la app con entorno falso, PGlite en memoria (`tests/support/pglite-client`), Gemini falso y `fetch` bloqueado; exporta `app` y `call()` (D011).
- `scripts/smoke.ts` (lo usa `init.sh`): imprime `GET /health` y `GET /status` y sale con 1 si alguno no da 200.
- `scripts/escenario.ts` y `bun run escenario`: siembra dos usuarios y 17 palabras de los seis tipos; login de ambos, crear colección, añadir palabras, leer por colecciones, comprobar que la colección no aparece como propia del otro usuario y borrar una palabra. Una línea `OK`/`FALLO` por paso; sale con 0 solo si todos pasan.
- `package.json`: scripts `escenario` y `smoke`. `tests/scripts.test.ts` ejecuta los dos scripts como procesos aparte.

### Verificación
- `./init.sh` → SMOKE OK con /health y /status en 200. `bun run escenario` → 8 OK, salida 0. `bun run typecheck` → 0. `env -u DATABASE_URL bun test` → 90 OK. F012 y F013 pasan a `true`.

### Notas para la siguiente iteración
- `init.sh` aún no ejecuta `contract --check` porque no existe el script `contract` (llega en P1).
- P2 (AC-COM-13) tendrá que ampliar `scripts/escenario.ts` con buscar, enlazar, ver con `owner: false` y quitar.

## 2026-12-01 — Iteración 9 (eval P0)

### Verificación
- `env -u DATABASE_URL bun test` → 90 OK. `bun run typecheck` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → 8 OK.
- Revisados los tests de F001–F014: aserciones reales, tabla de rutas igual a `app.routes`, red bloqueada incluso con `DATABASE_URL` externa en el entorno.
- Resultado: EVAL_PASS. Informe en `docs/progreso/P0-20261201-0014/README.md`.

### Notas para la siguiente iteración
- Siguiente: P1 (T009 contrato). N001–N004 siguen abiertos para Carlos.

## 2026-12-01 — Iteración 10 (build T009)

### Cambios
- `src/contract/schemas.ts`: esquemas Zod de los cuerpos reales (`{ message, data }`, `{ message, code }` con enum de códigos, `{ message }` de authGuard, 400 de zValidator, usuario, API key, estado, reto PoW).
- `src/contract/routes.ts`: registro `contractRoutes` con `defineRoute()` (añade el 400 de validación y el 401/400 de authGuard); de momento `/health`, `/status` y `/users/*`.
- `src/contract/openapi.ts`: `buildOpenApi()` (OpenAPI 3.1 con `z.toJSONSchema`, parámetros de query/path, `requestBody`, seguridad `ApiKeyAuth`), `serializeContract()` (claves ordenadas, sangría 2) y `diffContracts()`.
- `scripts/contract.ts` + `bun run contract` / `--check` (sale con 1 y lista `MÉTODO /ruta`). `contract/openapi.json` generado. `init.sh` ya lo ejecutaba en cuanto existiera el script.
- Tests `tests/contract/`: `openapi.test.ts` (estructura 3.1, `$ref`, título y versión, seguridad de las rutas declaradas), `check.test.ts` (0 en el repo, 1 nombrando `GET /health` con un archivo desfasado, archivo ausente, salida estable), `not-served.test.ts` (404 en `/openapi.json` y `/contract`).

### Verificación
- `bun run contract --check` → 0. `bun test tests/contract` → 14 OK. `env -u DATABASE_URL bun test` → 104 OK. `bun run typecheck` → 0. `./init.sh` → SMOKE OK.
- Comprobado a mano (test temporal, no commiteado) que las respuestas reales de las 6 rutas (2xx, 400, 401, 409) encajan en sus esquemas.
- F025, F026, F030 y F031 pasan a `true`.

### Needs Carlos
- N005: un POST con JSON vacío o mal formado responde 500 en vez de 400. El contrato lo describe como el 500 genérico; no se cambia sin tu decisión.

### Notas para la siguiente iteración
- T010: añadir a `contractRoutes` las rutas de `/words`, `/collections` y `/ai` (parámetros de ruta en `request.params`), el test de igualdad con `app.routes` y regenerar con `bun run contract`.

## 2026-12-01 — Iteración 11 (build T010)

### Cambios
- `src/contract/schemas.ts`: esquemas de palabras (sustantivo, verbo con `verbPrepositions`, adjetivo, preposición, conjunción, palabra simple), forma agrupada `GroupedWords` con sus 10 grupos, filas de `words`, resultado de búsqueda, `WordEnrichment` (`source` + `words`), colecciones (fila, detalle con `owner`, resumen con `wordCount`, fila `collection_words`). Registro `contractSchemas` con nombres (D013).
- `src/contract/openapi.ts`: los esquemas con nombre van a `components.schemas` y se referencian con `$ref` (error si dos rutas generan versiones distintas del mismo nombre).
- `src/contract/routes.ts`: las 16 rutas de `/collections`, `/words` y `/ai`, todas con `x-api-key`, con sus errores reales (404 de colección ajena, 409 `DUPLICATE_RECORD`, 503, 500). `contract/openapi.json` regenerado.
- Tests: `tests/contract/routes.test.ts` (F027), `security.test.ts` (F029; la seguridad se mide pidiendo cada ruta sin clave y viendo el 401 de authGuard; sustituye al bloque AC-05 de `openapi.test.ts`), `grouped-words.test.ts` (F032).

### Verificación
- `bun run contract --check` → 0. `bun test tests/contract` → 21 OK. `env -u DATABASE_URL bun test` → 111 OK. `bun run typecheck` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- Test temporal (no commiteado): los casos 2xx y 400 de las 22 rutas de `route-cases.ts` encajan en el esquema del contrato de su código.
- F027, F029 y F032 pasan a `true`.

### Notas para la siguiente iteración
- T011: el helper puede buscar la ruta en `contractRoutes` por método + ruta Hono y validar con `route.responses[status].schema`; si el código no está declarado, debe fallar. Los casos de `route-cases.ts` ya encajan todos.

## 2026-12-01 — Iteración 12 (build T011)

### Cambios
- `tests/support/contract-request.ts`: `apiRequest()` (envoltorio de `app.request`), `findContractRoute()` y `assertMatchesContract()`. Cada respuesta se valida con el esquema del contrato para su ruta y código; falla si la ruta no está en el contrato, si el código no está declarado o si el cuerpo no encaja (D014).
- `tests/api/*.test.ts` y `tests/support/route-cases.ts` usan `apiRequest()` en lugar de `app.request()`.
- `tests/api/contract-validation.test.ts`: demuestra que un campo de más, un tipo erróneo, un código no declarado y una ruta fuera del contrato hacen fallar; y que las rutas estáticas ganan a las de `:id`.

### Verificación
- `bun run typecheck` → 0. `env -u DATABASE_URL bun test` → 118 OK. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- F028 pasa a `true`.

### Notas para la siguiente iteración
- T012: los nuevos tests de `collections-ownership.test.ts` deben usar `apiRequest()`; el 404 de erase-word tiene que declararse en `src/contract/routes.ts` o el helper hará fallar el test.

## 2026-12-01 — Iteración 13 (build T012)

### Cambios
- `collectionsService.eraseWordFromCollection(userId, collectionId, wordId)`: comprueba primero que la colección es del usuario (404 `COLLECTION_NOT_REMOVE`, igual que `DELETE /collections/:id`) y responde 404 `WORD_NOT_IN_COLLECTION` si no borra ninguna fila (D017). El controlador pasa el `userId` de `x-api-key`.
- Contrato: `DELETE /collections/erase-word` declara el 404 con los dos códigos; `contract/openapi.json` regenerado.
- `tests/api/collections-ownership.test.ts`: AC-COL-01 (ajena y colección inexistente, mismo cuerpo que el DELETE), AC-COL-02 y AC-COL-03, con `apiRequest()`.

### Verificación
- `bun test tests/api/collections-ownership.test.ts` → 4 OK. `env -u DATABASE_URL bun test` → 122 OK. `bun run typecheck` → 0. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- F015, F016 y F017 pasan a `true`.

### Spec issues
- N006: PATCH y DELETE usan códigos distintos para la colección ajena; erase-word usa el de DELETE.

### Notas para la siguiente iteración
- T013: añadir a `collections-ownership.test.ts` los tests de AC-COL-04/05 (PATCH responde `COLLECTION_NOT_UPDATED`, DELETE `COLLECTION_NOT_REMOVE`, POST words `COLLECTION_NOT_FOUND`).

## 2026-12-01 — Iteración 14 (build T013)

### Cambios
- `tests/api/collections-ownership.test.ts`: un test por ruta de AC-COL-04 (PATCH → 404 `COLLECTION_NOT_UPDATED`, DELETE → 404 `COLLECTION_NOT_REMOVE`, POST `/:id/words` → 404 `COLLECTION_NOT_FOUND`), comprobando que la fila de la colección y sus palabras no cambian; y AC-COL-05: B lee `GET /collections/:id` con `owner: false` (el autor ve `owner: true`) y `GET /words/by-collections?ids=<id>` con sus palabras agrupadas. Todo con `apiRequest()`.
- El código ya cumplía estos criterios: no se ha tocado `src/`.

### Verificación
- `bun test tests/api/collections-ownership.test.ts` → 8 OK. `env -u DATABASE_URL bun test` → 126 OK. `bun run typecheck` → 0. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- F018, F019, F020 y F021 pasan a `true`.

### Notas para la siguiente iteración
- AC-COL-06..08 (`authorName` en `GET /collections`, enlazadas borradas) son la siguiente tarea de colecciones; N006 (códigos distintos entre PATCH y DELETE) sigue abierto.

## 2026-12-01 — Iteración 15 (build T014)

### Cambios
- `collectionsService.getByUserId`: cada colección de `GET /collections` lleva `authorName` (el `name` del autor), sacado con una consulta aparte a `users` para todos los autores a la vez (D018). Los demás campos no cambian.
- Contrato: `collectionSummarySchema` añade `authorName`; `contract/openapi.json` regenerado.
- `tests/api/collections.test.ts`: AC-COL-06 (nombre propio en las suyas, del autor en las enlazadas), AC-COL-07 (al borrar A su colección, desaparece de `GET /collections` de B y la fila de `user_collections_saved` ya no existe, por la cascada existente) y AC-COL-08 (claves de cada elemento = las de antes + `authorName`). El enlace se crea con `collectionsService.addToMyFavourites` (no hay ruta para enlazar).

### Verificación
- `bun test tests/api/collections.test.ts` → 3 OK. `env -u DATABASE_URL bun test` → 129 OK. `bun run typecheck` → 0. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- F022, F023 y F024 pasan a `true`.

### Notas para la siguiente iteración
- La relación Drizzle `collectionsRelations.users` une `collections.id` con `users.id` (debería ser `user_id`): no usarla. N006 sigue abierto.

## 2026-12-01 — Iteración 16 (eval P1)

### Verificación
- `bun run typecheck` → 0. `env -u DATABASE_URL bun test` → 129 OK. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- Script propio (borrado tras usarlo) con `app.request()` sobre PGlite y `assertMatchesContract` en cada respuesta: erase-word ajena/inexistente/no UUID/doble/sin clave, PATCH/POST words ajenos, lectura ajena, `authorName`, cascada de enlaces, `/openapi.json` y `/contract` → 18 OK, 0 fallos.
- `$ref` del contrato: 21, todos resuelven. Forma agrupada de `by-collections` (F032) correcta.

### Resultado: EVAL_FAIL
- F026 → `false`: cambiar un esquema de `contractSchemas` sin regenerar hace salir `--check` con 1, pero la salida solo dice `components: differs` y no nombra la ruta. Nueva tarea T019 (P1).
- Informe: `docs/progreso/P1-20261201-0035/README.md`.

### Notas para la siguiente iteración
- T019: en `diffContracts` (`src/contract/openapi.ts`), para cada esquema de `components.schemas` que difiera, buscar las operaciones que lo referencian (también a través de otros esquemas) y añadir `METHOD /path`. Probar cambiando un esquema compartido en `tests/contract/check.test.ts`.

## 2026-12-01 — Iteración 17 (build T019)

### Cambios
- `diffContracts` (`src/contract/openapi.ts`): para cada esquema de `components.schemas` que difiere añade `components.schemas.<Nombre>: differs` y, por cada operación que lo usa con `$ref` (directamente o a través de otros esquemas, en cualquiera de los dos documentos), `MÉTODO /ruta: uses changed schema <Nombre>`. El resto de `components` sigue como `components: differs` (D019).
- `tests/contract/check.test.ts`: `--check` con un `CollectionSummary` desactualizado sale con 1 y nombra `GET /collections`; `diffContracts` sigue `$ref` indirectos (`CollectionWord` → `CollectionSummary`, `Noun` → `GroupedWords`/`WordEnrichment`).

### Verificación
- `bun test tests/contract/check.test.ts` → 7 OK. `env -u DATABASE_URL bun test` → 131 OK. `bun run typecheck` → 0. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- A mano: campo extra en `collectionSummarySchema` sin regenerar → `--check` sale con 1 y lista `components.schemas.CollectionSummary: differs` y `GET /collections: uses changed schema CollectionSummary` (cambio deshecho).
- F026 vuelve a `true`.

## 2026-12-01 — Iteración 18 (eval P1)

### Verificación
- `bun run typecheck` → 0. `env -u DATABASE_URL bun test` → 131 OK. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- `--check` a mano: cambio anidado en `VerbPreposition` y cambio en `Status` sin regenerar → sale con 1 y nombra las rutas afectadas (cambios deshechos).
- Script propio (borrado) sobre PGlite con `assertMatchesContract`: propiedad en erase-word/PATCH/DELETE/POST words, `authorName`, 404 de `/openapi.json` y `/contract`, pares del contrato = `app.routes`, `info` → 15 OK, 0 fallos.

### Resultado: EVAL_PASS
- Todas las features de P1 siguen en `true`. Informe: `docs/progreso/P1-20261201-0050/README.md`.
- Siguen abiertos N001–N006; P1 no tiene features `byCarlos`.

### Notas para la siguiente iteración
- Siguiente fase: P2 (comunidad).

## 2026-12-01 — Iteración 19 (build T015)

### Cambios
- `GET /collections/community` (ruta estática antes de `/:id`): `communityQuerySchema` (`q` recortado, `limit` 1–50 por defecto 20, `offset` ≥ 0, constantes `COMMUNITY_DEFAULT_LIMIT`/`COMMUNITY_MAX_LIMIT`), `collectionsController.getCommunity` y `collectionsService.getCommunity`: colecciones de otros autores (incluidas las enlazadas), `ILIKE` en nombre o descripción con comodines escapados, orden `createdAt` desc e `id`, `{ items, total }` con `authorName`, `wordCount` y `saved` (D020).
- Contrato: ruta nueva con esquemas `CommunityCollection` y `CommunityPage`; `contract/openapi.json` regenerado.
- Tests: `tests/api/community.test.ts` (10 casos), caso nuevo en `tests/support/route-cases.ts` y 17 operaciones protegidas en `tests/contract/security.test.ts`.

### Verificación
- `bun test tests/api/community.test.ts` → 10 OK. `env -u DATABASE_URL bun test` → 143 OK. `bun run typecheck` → 0. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- F033, F034, F035, F036 y F044 pasan a `true`. F046 (las tres rutas en el contrato) sigue en `false` hasta que existan `POST`/`DELETE /collections/:id/save`.

### Notas para la siguiente iteración
- Los 400 de `limit`/`offset` tienen la forma del validador (`success: false`, `error`), no `{ message, code }`, igual que el resto de validaciones.

## 2026-12-01 — Iteración 20 (build T016)

### Cambios
- `POST /collections/:id/save` (`collectionsController.saveCollection`, `collectionsService.addToMyFavourites` reescrito): 404 `COLLECTION_NOT_FOUND`, 400 `OWN_COLLECTION`, inserción idempotente con `onConflictDoNothing`; responde 200 con la forma de un elemento de `GET /collections` (`owner: false`, `authorName`, `wordCount`).
- `DELETE /collections/:id/save` (`unsaveCollection`, `removeFromMyFavourites`): borra solo el enlace y devuelve `{ userId, collectionId }`; 404 `SAVED_COLLECTION_NOT_FOUND` si no estaba enlazada (D021).
- Contrato: dos rutas nuevas y el esquema `SavedLink`; `defineRoute` ya no pisa el 400 propio de una ruta, lo une al del validador/authGuard. `contract/openapi.json` regenerado.
- Tests: `tests/api/community-save.test.ts` (6 casos: AC-COM-05..08 y 11), dos casos en `tests/support/route-cases.ts`, 19 operaciones protegidas en `tests/contract/security.test.ts` y la ruta nueva en la lista de `$ref` indirectos de `tests/contract/check.test.ts`.

### Verificación
- `bun test tests/api/community-save.test.ts` → 6 OK. `env -u DATABASE_URL bun test` → 153 OK. `bun run typecheck` → 0. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- F037, F038, F039, F040, F043 y F046 pasan a `true`.

### Notas para la siguiente iteración
- Queda P2: AC-COM-09/10/12 y el recorrido de comunidad en el escenario (AC-COM-13), según las tareas pendientes del plan.

## 2026-12-01 — Iteración 21 (build T017)

### Cambios
- `tests/api/community-linked.test.ts` (3 casos): Anna enlaza la colección de Bruno; Bruno añade palabras con `POST /collections/:id/words` y Anna las ve en `GET /collections/:id`, `GET /words/by-collections` y en el `wordCount` de `GET /collections` sin volver a enlazar (el enlace sigue siendo una fila); una palabra que Bruno borra con `erase-word` desaparece también para Anna; `PATCH`, `DELETE /collections/:id`, `POST /collections/:id/words` y `erase-word` de Anna sobre la colección enlazada responden 404 y no cambian la fila, las palabras ni el enlace.
- Sin cambios en el código del producto: el comportamiento ya era correcto (las colecciones enlazadas se leen por referencia).

### Verificación
- `bun test tests/api/community-linked.test.ts` → 3 OK. `env -u DATABASE_URL bun test` → 156 OK. `bun run typecheck` → 0. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → OK.
- F041 y F042 pasan a `true`.

### Notas para la siguiente iteración
- Queda T018 (recorrido de comunidad en el escenario, AC-COM-13). AC-COM-12 (F044) ya está en `true`.

## 2026-12-01 — Iteración 22 (build T018)

### Cambios
- `scripts/escenario.ts`: cuatro pasos nuevos de comunidad tras el recorrido de colecciones. Ben busca con `GET /collections/community?q=verk` la colección «Verkehr» de Anna (`saved: false`), la enlaza con `POST /collections/:id/save`, la ve en `GET /collections` con `owner: false` (y `saved: true` en community) y la quita con `DELETE /collections/:id/save`; se comprueba que deja de salir para Ben y que la de Anna sigue con sus palabras.

### Verificación
- `bun run escenario` → 12 líneas OK y `ESCENARIO OK` (salida 0). `env -u DATABASE_URL bun test` → 156 OK. `bun run typecheck` → 0. `./init.sh` → SMOKE OK.
- F045 pasa a `true`.

### Notas para la siguiente iteración
- Todas las tareas de P2 están hechas: toca la evaluación de P2.

## 2026-12-01 — Iteración 23 (eval P2)

### Verificación
- `bun run typecheck` → 0. `env -u DATABASE_URL bun test` → 156 OK. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → ESCENARIO OK.
- Sondeo manual con `scripts/support/offline-app.ts` (comodines en `q`, límites raros, guardar la propia, quitar dos veces, autor que borra la colección, sin key): todo según `specs/comunidad.md`.

### Resultado: EVAL_PASS
- F033–F046 siguen en `true`. Informe: `docs/progreso/P2-20261201-0100/README.md`.
- Siguen abiertos N001–N006; P2 no tiene features `byCarlos`.

### Notas para la siguiente iteración
- Un script ad hoc que importe `offline-app.ts` necesita `process.exit()` al final (PGlite mantiene el proceso vivo).

## 2026-12-01 — Iteración 24 (plan)

### Cambios
- `FEEDBACK.md` procesado: «[N002] Sí, adelante.» → N002 cerrado; feature F047 (`source: feedback`) y tarea T020 en P2: `runInTransaction` anidado reutiliza la transacción activa como savepoint, con la lógica compartida entre `src/lib/client.ts` y `tests/support/pglite-client.ts` (D022: va en P2 porque el roadmap no tiene más fases).
- `specs/` sin cambios desde el último plan; todas las demás features en `true`.

### Needs Carlos
- Siguen abiertos N001, N003, N004, N005 y N006.

### Notas para la siguiente iteración
- Build T020, empezando por `tests/lib/transaction.test.ts`; después, evaluación de P2 de nuevo.

## 2026-12-01 — Iteración 25 (build T020)

### Cambios
- `src/lib/transaction.ts`: `createTransactionRunner(getRoot, storage)`; si hay transacción activa en el `AsyncLocalStorage`, abre un savepoint sobre ella en vez de otra transacción en otra conexión (D023).
- `src/lib/client.ts` y `tests/support/pglite-client.ts` usan ese mismo runner: los tests ejercitan el código de producción. Sin migraciones, esquema ni rutas.
- Tests: `tests/lib/transaction.test.ts` (anidado + fallo exterior → nada guardado; fallo interno capturado → el exterior sigue; sin anidar → igual que antes; los dos clientes usan el runner) y `tests/api/enrich-rollback.test.ts` (`POST /words/enrich` con fallo en las preposiciones → 500 y ninguna palabra suelta; después la misma petición guarda todo).

### Verificación
- `env -u DATABASE_URL bun test` → 162 OK. `bun run typecheck` → 0. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → ESCENARIO OK.
- F047 pasa a `true`.

### Notas para la siguiente iteración
- Todas las tareas de P2 hechas: toca evaluar P2 de nuevo.

## 2026-12-01 — Iteración 26 (eval P2)

### Verificación
- `bun run typecheck` → 0. `env -u DATABASE_URL bun test` → 162 OK. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → ESCENARIO OK.
- Sondeo manual con `scripts/support/offline-app.ts` (comodines, límites, guardar/quitar, edición ajena, borrado del autor, enrich de un verbo) y revisión del código de T020: todo correcto.

### Resultado: EVAL_PASS
- F033–F047 siguen en `true`. Informe: `docs/progreso/P2-20261201-0155/README.md`.

### Needs Carlos
- Siguen abiertos N001, N003, N004, N005 y N006.

## 2026-12-01 — Iteración 27 (plan)

### Cambios
- `FEEDBACK.md` procesado:
  - «[N001] Las migraciones de drizzle/ deben estar en git…» → N001 cerrado; F049 y T022 (quitar la línea rota `drizzle/# Logs` del `.gitignore`, dejar `# Logs` solo).
  - «[N003] Dejarlo así…» → N003 cerrado, sin trabajo.
  - «[N004] Correcto como está…» → N004 cerrado, sin trabajo.
  - «[N005] Sí: un cuerpo JSON vacío o mal formado debe responder 400…» → N005 cerrado; F048 y T021 (400 central, contrato y tests).
  - «[N006] Dejarlo como está…» → N006 cerrado, sin trabajo.
- Cambio en `specs/01-architecture.md`: la nota sobre `.gitignore` ahora dice que las migraciones van en git; ningún criterio de aceptación nuevo ni cambiado. Todos los AC de las specs tienen feature.
- D024: T021 y T022 en P2 (el roadmap no tiene más fases).

### Spec issues
- N005 pide el mismo «code» que los demás errores de validación, pero esos no llevan code (cuerpo de @hono/zod-validator). Lectura elegida: mismo cuerpo `validationErrorBody`. Abierto como N007.

### Needs Carlos
- N007 (ver arriba).

### Notas para la siguiente iteración
- Build T022 (rápida) y T021 (test primero: `tests/api/malformed-json.test.ts`); después, evaluación de P2.

## 2026-12-01 — Iteración 28 (build T021)

### Cambios
- `src/app.ts`: `app.onError` reconoce el `HTTPException` 400 «Malformed JSON in request body» que lanza el validador json de Hono (cuerpo vacío o mal formado) y responde 400 con `{ success: false, error: ZodError }` (un issue `custom` con ese mensaje), el mismo cuerpo que @hono/zod-validator. Nada más cambia (D025).
- `src/contract/routes.ts`: la descripción del 400 en las rutas con cuerpo JSON lo menciona; `contract/openapi.json` regenerado. No había ninguna mención a un 500 por JSON mal formado.
- Test nuevo `tests/api/malformed-json.test.ts`: recorre todas las rutas del contrato con `request.json` (11) con cuerpo vacío y `{mal` vía `apiRequest()` → 400; y un cuerpo JSON válido pero incorrecto sigue dando el 400 de siempre.

### Verificación
- El test nuevo fallaba antes del cambio (500) y pasa después. `env -u DATABASE_URL bun test` → 186 OK. `bun run typecheck` → 0. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → ESCENARIO OK.
- F048 pasa a `true`.

### Needs Carlos
- Sigue abierto N007 (si quieres un `code` en los 400 de validación).

### Notas para la siguiente iteración
- Queda T022 (`.gitignore`); después, evaluación de P2.

## 2026-12-01 — Iteración 29 (build T022)

### Cambios
- `.gitignore`: la línea rota `drizzle/# Logs` pasa a `# Logs` (sin entrada `drizzle/`). Las migraciones siguen versionadas.
- `CLAUDE.md`: quitado el aprendizaje sobre esa línea.

### Verificación
- `grep -n drizzle .gitignore` → vacío; `grep -n '^# Logs$' .gitignore` → línea 42; `git check-ignore drizzle/0000_x.sql` → no ignorado (salida 1); `git ls-files drizzle` sigue listando las migraciones.
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 186 OK; `./init.sh` → SMOKE OK.
- F049 pasa a `true`.

### Needs Carlos
- Sigue abierto N007.

### Notas para la siguiente iteración
- P2 sin tareas pendientes: toca la evaluación de P2.

## 2026-12-01 — Iteración 30 (eval P2)

### Verificación
- `bun run typecheck` → 0. `env -u DATABASE_URL bun test` → 186 OK. `bun run contract --check` → 0. `./init.sh` → SMOKE OK. `bun run escenario` → ESCENARIO OK.
- Sondeo manual de T021 (cuerpo vacío, `{mal`, charset, sin content-type, `null`, `[]`, sin API key, ruta inexistente) y comprobación de T022 en `.gitignore`: todo correcto.

### Resultado: EVAL_PASS
- F033–F049 siguen en `true`. Informe: `docs/progreso/P2-20261201-1050/README.md`.

### Spec issues
- N008: `authGuard` responde en español aunque las specs dicen mensajes de la API en inglés «como hoy». Se deja como está.

### Needs Carlos
- N007 y N008 abiertos.

## 2026-12-08 — Iteración 1 (plan v2: P3 a P7)

### Cambios en las specs
- Specs ampliadas a la v2 (commit `78a4c54`): nuevas `modelo-datos.md`, `enriquecimiento.md`, `diccionario-colecciones.md`, `api-v2.md` (+ `ejemplos-api/`), `ia-control.md`, `correcciones.md`, `colecciones-ia.md`, `frases.md`, `minichat.md`; roadmap con P3 a P7.
- Criterios cambiados (feature nueva y `evalNote` en la vieja): AC-PRUEBAS-03/04/05/08 y Datos (F003→F050, F004→F051, F005→F052, F008→F053, F014→F054), AC-COL-01/02/03/04/05 (F015→F055, F016→F056, F017→F057, F020→F058, F021→F059), AC-COM-09/10 (F041→F060, F042→F061), AC-CONTRATO-08 (F032→F062). Nuevos AC-CONTRATO-09/10 (F063, F064).
- Features nuevas F050–F140 (91): modelo (F065–F073), enriquecimiento (F074–F083), diccionario y colecciones (F084–F094), control de IA (F095–F105), correcciones (F106–F112), colecciones con IA (F113–F122), frases (F123–F133), minichat (F134–F140).
- Fases P3 a P7 añadidas con sus objetivos y demos; categorías nuevas (model, dictionary, ai, overrides, sentences, chat); tareas T023–T052. Todas las features en `false` tienen tarea.
- Decisiones: D026 (corte a la v2 por pasos; búsqueda y enriquecimiento fuera del router entre T027 y T032/T034), D027 (arranque de la cola y el mantenimiento con una llamada en `index.ts`).

### FEEDBACK.md procesado
- «Specs ampliadas a la v2 (fases P3 a P7)… Actualiza CLAUDE.md»: `CLAUDE.md` actualizado (fuera la regla de no migrar; `drizzle-kit` con entorno falso; `src/ai/`, `src/db/seed/`, `evals/`, `specs/api-v2.md` y `specs/ejemplos-api/` compartidos con la app; sin dependencias nuevas en la v2; `index.ts` con una única llamada de arranque). Las fases y tareas salen de las specs (arriba).

### Pendientes
- N007 cerrado: `api-v2.md` fija que los 400 de validación siguen con el cuerpo de @hono/zod-validator.
- N008 sigue abierto (mensajes de `authGuard` en español).

### Spec issues
- N009: `01-architecture.md` dice que `index.ts` no cambia, pero `ia-control.md` arranca la cola y el mantenimiento al iniciar el servidor. Lectura: una llamada en `index.ts` (D027).
- N010: AC-IA-01 (cuota de chat) está en P4 y `/ai/chat` llega en P7. Lectura: en P4 se prueba a nivel de módulo y en P7 por HTTP.
- N011: AC-CONTRATO-08 está en P3 pero abarca rutas de P4 a P7. Lectura: cada fase describe las rutas construidas; cierre completo en P7 (T052).

### Needs Carlos
- N008, N009, N010, N011 (ver `plan.json` → pending).

### Notas para la siguiente iteración
- Empieza por T023 (retirar rutas v1). T024, T025 y T026 son piezas puras independientes; T027 es el corte grande (migración v2): genera la migración con drizzle-kit y prueba la ruta v1→v2 sobre PGlite.
- `drizzle.config.ts` importa `env.ts`: pon `ENV=PROD DATABASE_URL=postgres://test@127.0.0.1:1/test GEMINI_API_KEY=test` para `bun run db:generate`.

## 2026-12-08 — Iteración 1 (build T023)

### Cambios
- Retiradas las nueve rutas v1 de `specs/api-v2.md`: fuera de los routers (`ai.router.ts` y `ai.controller.ts` borrados; `words.router.ts` solo con `GET /words/search`; `collections.router.ts` sin `/search`, `/:id/words` ni `/erase-word`), del contrato (`src/contract/routes.ts`, y `WordRow`/`WordAnalysis` de `schemas.ts`) y de `contract/openapi.json`.
- Quitado el código que solo usaban ellas: `wordsService.insert`/`getWordsByCollections`, `collectionsService.getByName`/`associateWordToCollection`/`eraseWordFromCollection`, sus métodos de controller y sus validadores. `aiService`, `insertRaw`, `getWordByExact` y `getCompleteWordsByIds` siguen (los usa `/words/enrich` y los seeds).
- `src/app.ts`: middleware con la lista `RETIRED_ROUTES` que responde 404 «Route not found» (D028); sin él, `erase-word` y `search` caían en `/collections/:id` con 400.
- Tests: nuevo `tests/api/retired-routes.test.ts` (F093). Adaptados `route-cases.ts`, `ai.test.ts` (todo por `/words/enrich`), `collections-ownership`, `community-linked` (las altas/bajas de palabras van directas a la base), `community`, `contract-validation`, `contract/check`, `contract/security` (10 rutas protegidas), `malformed-json` (6 rutas JSON) y `contract/grouped-words` (ahora sobre `WordEnrichment`).
- Escenario: «añadir palabras» siembra en la base (`addWordsToCollection` en `tests/support/seed.ts`), «leer la colección con sus palabras» usa `GET /collections/:id`, y sale «borrar una palabra» (D029; vuelve con el escenario v2).

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 171 OK; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F093 pasa a `true`.

### Needs Carlos
- Siguen abiertos N008, N009, N010 y N011.

### Notas para la siguiente iteración
- Las tablas v1 siguen hasta T027. Las rutas v1 que quedan: `GET /words/search`, `POST /words/enrich` y las de colecciones/comunidad.

## 2026-12-08 — Iteración 2 (build T024)

### Cambios
- `src/lib/text.ts`: utilidad única de normalización (`normalizeText`, `foldGerman`, `searchKey`): minúsculas, espacios unidos, ¿¡ y puntuación final fuera, ä→ae/ö→oe/ü→ue/ß→ss y acentos españoles fuera (la ñ se conserva) para buscar.
- `src/ai/validate/lexeme.ts`: validación determinista con reglas como datos (general, sustantivo, verbo separable e inseparable, adjetivo, sentidos) y `mergeSenses` para fusionar sentidos con el mismo uso y alguna traducción común. Tipos `LexemeDraft`/`SenseDraft` con los nombres de la API. Decisiones D030 y D031.
- Tests escritos primero: `tests/lib/text.test.ts` y `tests/ai/validate-lexeme.test.ts`.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 210 OK; `bun run contract --check` → al día; `./init.sh` → SMOKE OK.
- F079 pasa a `true`.

### Notas para la siguiente iteración
- `validateLexeme(draft, { prepositions })`: cuando exista `src/db/seed/closed-classes.ts` (T029), pasa el conjunto de sus preposiciones. El esquema de IA (`src/ai/schemas/enrich.ts`) debería producir `LexemeDraft`.
- Las columnas `lemma_search`/`translations_search` de T027 deben dar el mismo resultado que `searchKey`.

## 2026-12-08 — Iteración 3 (build T025)

### Cambios
- `src/services/lexeme.mapper.ts`: mapeador único y puro `toLexeme`, `toLexemeHeader` (Lexeme sin `senses`), `toSense` y `toCollectionItem`. Gramática según `pos` como datos (`GRAMMAR_BY_POS`, `GRAMMAR_FIELDS`), el resto a `null`; sentidos por `order`; `preposition` como `{ lexemeId, word, case }`; `private` según `ownerUserId`; `overridden: false` hasta T041. Decisiones D032 y D033.
- `src/contract/schemas.ts`: esquemas Zod `Sense`, `Lexeme`, `LexemeHeader`, `CollectionItem` y sus objetos de gramática, registrados en `contractSchemas` (sin rutas todavía: `openapi.json` no cambia).
- `src/ai/validate/lexeme.ts`: enums `GOVERNED_CASES` y `WORD_ORDERS`.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 232 OK; `bun run contract --check` → al día; `./init.sh` → SMOKE OK.
- F071 pasa a `true`.

### Notas para la siguiente iteración
- T027: las filas de `typeof <tabla>.$inferSelect` deben encajar con `LexemeRecord`/`SenseRecord` (nombres camelCase: `prepLexemeId`, `prepCase`, `auxOverride`, `ownerUserId`); la consulta debe unir el lema de la preposición como `prepLemma`.

## 2026-12-08 — Iteración 4 (build T026)

### Cambios
- `src/ai/models.ts`: listas gratuitas `FLASH_MODELS` y `FLASH_LITE_MODELS`, `FREE_MODELS` y `MODELS_BY_FUNCTION` (`enrich`, `corrections`, `collections`: Flash primero; `chat`, `review`: flash-lite primero) con `modelsFor()`.
- `src/ai/client.ts`: `GeminiClient` con `executeWithFallback(función, operación)` (mismo comportamiento de antes: modelos caídos fuera, espera de 65 s por límite) y `generateText(función, petición)`. Es el único archivo que importa `@google/genai`.
- `src/services/ai.service.ts` usa `geminiClient.generateText("enrich", …)`; el enriquecimiento pasa a probar Flash primero (antes empezaba por flash-lite). Decisiones D034 y D035.
- Tests: `tests/ai/models.test.ts` (F082) y `tests/ai/genai-boundary.test.ts` (F105).

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 242 OK; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F082 y F105 pasan a `true`.

### Notas para la siguiente iteración
- Las llamadas nuevas a la IA usan `geminiClient.generateText(<función>, …)`. El freno global (AC-IA-04) debe engancharse en `executeWithFallback` cuando todos los modelos den `RESOURCE_EXHAUSTED`.

## 2026-12-08 — Iteración 5 (build T027)

### Cambios
- Esquema v2 en `src/db/models/lexemes.ts` (lexemes y las cinco tablas de gramática) y `src/db/models/senses.ts`; `collection_items` en `collections.ts`. Enums con los valores de `src/ai/validate/lexeme.ts`.
- Migraciones: `0008_drop_v1_vocabulary` (borra las tablas y enums v1 sin uso y vacía `collections` y `user_collections_saved`), `0009_search_key_functions` (funciones SQL `search_key`/`search_keys`, a mano) y `0010_lexemes_and_senses` (tablas v2; `lemma_search` y `translations_search` son columnas generadas). Decisiones D036–D038.
- Fuera el código v1 de palabras (servicios, controladores, routers, validador y esquemas del contrato); `GET /words/search` y `POST /words/enrich` vuelven con T032 y T034 (D026).
- `collections.service`: `Collection` v2 con `wordCount` = items; `GET /collections/:id` (y POST/PATCH) devuelve `{ collection, items }` con el mapeador, ordenado por `addedAt` (D039).
- Tests: semillas v2 en `tests/fixtures/lexemes.ts` y `seedLexemes()` (inserción directa hasta T028, D040); `tests/db/cutover.test.ts` y `tests/db/lexemes.test.ts` nuevos; tests de colecciones, comunidad, rutas, contrato y escenario pasados a sentidos. Quitados los tests de las rutas de palabras v1.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 229 OK; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK; `drizzle-kit generate` → sin cambios pendientes.
- F050, F051, F065, F067, F069, F072 y F092 pasan a `true`. F005 y F008 llevan una nota: sus rutas están fuera hasta T032/T034.

### Notas para la siguiente iteración
- T028: mover `signatureOf()` de `tests/support/seed.ts` al servicio de lexemas y hacer que `seedLexemes()` guarde con ese servicio. La base ya rechaza con CHECK (código 23514) las incoherencias de AC-MODELO-04, pero el servicio debe dar antes el error claro.
- La consulta de items con gramática y preposición está en `collections.service.ts` (`findItems`); T031/T032 pueden extraerla cuando haya un segundo uso.
- Producción: al arrancar, 0008 vacía las colecciones v1 (decidido en la especificación: no se migran datos).

## 2026-12-08 — Iteración 6 (build T028)

### Cambios
- `src/services/lexemes.service.ts`: `lexemesService.save`/`saveMany` (una transacción), `signatureOf()` (movida desde `tests/support/seed.ts`) y `lexemeInvariantErrors()`. Reutiliza el lexema por `(lemma, pos, signature)` y los sentidos globales con el mismo uso y una traducción común; los nuevos van al final. Errores 422 `INVALID_LEXEME` y `UNKNOWN_PREPOSITION`. Decisiones D041–D043.
- Semillas: `tests/fixtures/lexemes.ts` con los lexemas de los ejemplos (verlassen con dos sentidos, Bus, Zug, traducciones y ejemplos alineados) y los mínimos de `pruebas.md` (für, Haus, Milch sin plural, sein irregular, schnell). `seedLexemes()` guarda con el servicio; `toLexemeInput()` convierte una entrada de fixture.
- Tests nuevos: `tests/services/lexemes.service.test.ts` y `tests/db/seeds.test.ts`.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 243 OK; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F054 y F068 pasan a `true`. F073 sigue en `false`: le faltan las clases cerradas sembradas (T029).

### Notas para la siguiente iteración
- T029: al terminar, comprobar también F073 (clases cerradas sembradas) y ponerla en `true`. Las semillas de test vuelven a guardar mit, zu, auf y für: el servicio reutiliza el lexema sembrado y, si no comparten traducción, añade el sentido de la fixture al final.
- Enriquecimiento (T034): pasar el `LexemeDraft` validado a `lexemesService.saveMany`; `saveMany` ya comprueba las invariantes y une sentidos.

## 2026-12-08 — Iteración 7 (build T029)

### Cambios
- `src/db/seed/closed-classes.ts`: 5 artículos, 16 pronombres (personales, sich y posesivos), 33 preposiciones con su caso y las 16 contracciones, y 27 conjunciones con su orden; un sentido con 1–3 traducciones cada uno (nota en sein/ihr/Ihr posesivos). `DECLINED_FORMS`: mapa de formas declinadas (den, einem, mir, euch, ihre…) a la clave del lexema sembrado.
- `src/db/seed/closed-classes-sql.ts` y `scripts/seed-closed-classes.ts` (`bun run seed:closed-classes`, `--check`): generan la migración de datos `drizzle/0011_seed_closed_classes.sql` (creada con `drizzle-kit generate --custom`). Decisiones D044–D046.
- `signatureOf` pasa a `src/lib/lexeme-signature.ts` y admite el subtipo de pronombre; `LexemeInput` acepta `pronoun: { type }`.
- Tests: `tests/db/closed-classes.test.ts` nuevo; ajustados `tests/db.test.ts` (base nueva = solo clases sembradas), `tests/db/seeds.test.ts` (las preposiciones y la conjunción de las semillas reutilizan las sembradas) y la prueba de preposición desconocida (ahora «entgegen», porque «an» ya está sembrada).

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 252 OK; `bun run contract --check` y `bun run seed:closed-classes --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK; `drizzle-kit generate` → sin cambios pendientes.
- F066, F070 y F073 pasan a `true`.

### Notas para la siguiente iteración
- T034 (`POST /words/enrich`): resolver primero con `DECLINED_FORMS` y con los lexemas `seeded` sin llamar a la IA; el `ValidationContext.prepositions` puede salir de `PREPOSITIONS` o de la base.
- Para cambiar una clase cerrada ya desplegada hará falta una migración de datos nueva (0011 no debe cambiar una vez aplicada en producción).

## 2026-12-08 — Iteración 8 (build T030)

### Cambios
- `src/contract/schemas.ts`: componentes `Sentence` (huecos como unión por `kind` en `SentenceSlot`), `AiQuota` y `AiJob`; `namedSchemas` exportado. Enumeraciones de frases, trabajos y cuotas en `src/contract/values.ts` (D047).
- `src/contract/openapi.ts`: publica en `components.schemas` todos los esquemas con nombre, aunque ninguna ruta los use aún (D048). `contract/openapi.json` regenerado.
- `tests/support/api-examples.ts`: carga `specs/ejemplos-api/`, lista `PENDING_V2_ROUTES` (ruta → tarea que la construye) y compara claves a todos los niveles (D049, D050). `apiRequest()` hace esa comparación en cada respuesta de una ruta con ejemplo.
- `tests/contract/examples.test.ts` nuevo (AC-CONTRATO-08/09/10). En `tests/api/collections.test.ts` sobran las comparaciones de claves a mano.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 276 OK, 19 saltados (los ejemplos de rutas sin construir); `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F063 y F064 pasan a `true`. F062 sigue en `false` con nota: se cierra cuando `PENDING_V2_ROUTES` quede vacía.

### Notas para la siguiente iteración
- Cada tarea que construya una ruta v2 (T031, T032, T034, T036, T041–T043, T048, T049, T051) debe quitarla de `PENDING_V2_ROUTES`; el test de ejemplos falla si no. Su ejemplo pasa entonces a validarse y sus tests de API comparan claves con él.
- Las tareas de frases, trabajos y cuotas deben importar sus enumeraciones de `src/contract/values.ts`.
- T051 (o la última ruta v2): poner F062 en `true`.

## 2026-12-08 — Iteración 9 (build T031)

### Cambios
- Rutas nuevas: `GET /collections/items?ids=` (1–50, agrupadas en el orden de `ids` y luego por `addedAt`; ids desconocidos ignorados), `POST /collections/:id/items` (1–100 sentidos, solo los nuevos en la respuesta, 400 `UNKNOWN_SENSE` sin añadir nada si alguno no existe o es privado de otro) y `DELETE /collections/:id/items/:senseId` (`{ removed: true }`, 404 `NOT_FOUND` si no estaba).
- Colección ajena o inexistente: POST items → 404 `COLLECTION_NOT_FOUND`, DELETE item → 404 `COLLECTION_NOT_REMOVE` (cada ruta hereda el código de la v1 que sustituye, según N006). Decisiones D051–D053.
- `src/services/sense-hooks.ts`: gancho `onSensesAdded` vacío, llamado con los sentidos añadidos.
- Contrato: esquemas `CollectionItemList` y `RemovedItem`; las tres rutas salen de `PENDING_V2_ROUTES` y sus ejemplos (incluido `error-unknown-sense.json`) se validan.
- Tests: `tests/api/collection-items.test.ts` nuevo; `collections-ownership.test.ts` y `community-linked.test.ts` usan ya las rutas de items; casos nuevos en `tests/support/route-cases.ts`. El escenario añade los sentidos por la API.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 302 OK, 15 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F055–F061 y F087–F091 pasan a `true`.

### Notas para la siguiente iteración
- Frases (specs/frases.md): rellenar `onSensesAdded` en `src/services/sense-hooks.ts`; ya corre dentro de la transacción de añadir items.
- Los sentidos privados aún no se crean por la API (llegan con T041/T042); el test de AC-DICC-07 los inserta directamente en `senses`.

## 2026-12-08 — Iteración 10 (build T032)

### Cambios
- Rutas nuevas: `GET /words/search?q=` (2–60 caracteres; lema o traducción, normalizado con `searchKey`; exactas, luego prefijos, luego contiene o parecido con pg_trgm; hasta 20 lexemas con sus sentidos visibles; sin IA) y `GET /lexemes/:id` (404 `NOT_FOUND`; sin sentidos privados ajenos). Decisiones D054–D056.
- `src/services/lexeme-records.ts`: lectura compartida de lexemas y sentidos (`findLexemes`, `findLexemeRecords`, `visibleTo`); `collections.service.ts` la usa ahora en `findItems` y `addItems`. `escapeLike` pasa a `src/lib/text.ts`.
- Contrato: esquema `LexemeList`; las dos rutas salen de `PENDING_V2_ROUTES` y `search-bank.json` se valida.
- Semillas: Bahn, Bahnhof y Autobahn. Tests: `tests/api/dictionary.test.ts` nuevo; casos nuevos en `tests/support/route-cases.ts`; ajustados los tests de contrato (rutas protegidas, diff por `$ref`, lista de rutas v2).

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 321 OK, 14 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F052, F084, F085 y F086 pasan a `true`.

### Notas para la siguiente iteración
- T034 (`POST /words/enrich`): devolver los lexemas con `findLexemes(userId, ids)` de `src/services/lexeme-records.ts` y añadir la ruta a `src/routers/words.router.ts` (antes de cualquier ruta dinámica).
- Las correcciones (T041) deben aplicarse en `findLexemes`, que es por donde pasan búsqueda, lexema por id y enrich.

## 2026-12-08 — Iteración 11 (build T033)

### Cambios
- `src/ai/prompts/enrich.ts`: prompt v2 en inglés (rol, dos lecturas, solo clases abiertas, clases cerradas solo con lema y `pos`, regla de sentidos reflexivos y con preposición, hasta 4 sentidos, gramática) con los 8 ejemplos trampa como datos (`ENRICH_TRAP_EXAMPLES`); `buildEnrichRequest` y `buildEnrichRetryRequest` (reintento de una entrada con sus errores, para T034).
- `src/ai/schemas/enrich.ts`: esquema Zod de salida (`analysis` antes de `entries`; cada entrada tiene la forma de `LexemeDraft`), `ENRICH_RESPONSE_SCHEMA`, `parseEnrichOutput`, `isClosedClassEntry`. `src/ai/schemas/gemini.ts` (`toGeminiSchema`, con `propertyOrdering`) lo comparte ahora el servicio v1.
- `lexemesService.validationContext()`: preposiciones guardadas para `validateLexeme`.
- `evals/enrich.json`: 14 casos (8 trampa + Haus, schön, gehen, aufstehen, Mädchen, schnell), con salida correcta y, en 5, salida rota. Decisiones D057–D059.
- Tests: `tests/ai/enrich-prompt.test.ts` (AC-ENRIQ-08) y `tests/ai/enrich-evals.test.ts` (AC-ENRIQ-10), con `tests/support/enrich-evals.ts` (`runEval`: Gemini falso → esquema → validación → guardado → comparación). El Gemini falso acepta ya cualquier JSON.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 353 OK, 14 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F081 y F083 pasan a `true`.

### Notas para la siguiente iteración
- T034: componer `buildEnrichRequest` + `parseEnrichOutput` + `validateLexeme` (con `lexemesService.validationContext()`) + `buildEnrichRetryRequest` para cada entrada rota + enlace de `isClosedClassEntry` al lexema sembrado + `saveMany`. `tests/support/enrich-evals.ts` ya hace ese camino sin reintento: sirve de guía y las salidas de `evals/enrich.json` sirven para los tests de la ruta (verlassen → `enrich-verlassen.json`, aufstehen roto → reintento).
- El servicio v1 `src/services/ai.service.ts` y `src/validators/ai.validators.ts` solo los usan tests; T034 puede retirarlos junto con `DEFAULT_GEMINI_OUTPUT` del Gemini falso.

## 2026-12-08 — Iteración 12 (build T034)

### Cambios
- `POST /words/enrich` v2 (`src/services/enrich.service.ts`, ruta en `words.router.ts`, `dictionaryController.enrich`, `enrichSchema`): forma declinada de clase cerrada (dem, mich…) o lema guardado (`lemma_search` exacto) → `source: "database"` sin IA; si no, una llamada a Gemini, validación con `validateLexeme`, un reintento por entrada rota (en paralelo), enlace de las clases cerradas al lexema sembrado y `saveMany` → `source: "ai"`. Sin entradas válidas o con la IA caída: 404 `WORD_NOT_FOUND` sin guardar nada. `context` llega al prompt. Decisiones D060–D062.
- Contrato: esquema `EnrichResult`; la ruta sale de `PENDING_V2_ROUTES` y `enrich-verlassen.json` y `error-word-not-found.json` se validan.
- Retirados el servicio v1 `src/services/ai.service.ts` y `src/validators/ai.validators.ts`; el Gemini falso responde por defecto `{ analysis: "", entries: [] }`.
- Tests: `tests/api/enrich.test.ts` nuevo; caso de la ruta en `route-cases.ts`; ajustados los tests de contrato (rutas v2, diff por `$ref`, rutas protegidas), `isolation.test.ts` y `models.test.ts`.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 372 OK, 12 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F053, F074–F078 y F080 pasan a `true`.

### Notas para la siguiente iteración
- El 503 `AI_UNAVAILABLE` (freno global) y la cuota no están en `/words/enrich`: entran con el control de IA de P4 (`enrichService.enrich` es el punto donde comprobarlo antes de `askAi`).
- Una palabra con algún lexema guardado nunca vuelve a la IA (p. ej. «sein» devuelve solo el posesivo sembrado), tal como fija el orden de la spec.

## 2026-12-08 — Iteración 13 (build T035)

### Cambios
- `scripts/escenario.ts` reescrito para la v2 (AC-DICC-11): siembra usuarios y vocabulario sin «verlassen»; login; buscar verlassen (vacío); `POST /words/enrich` con el Gemini falso (salida correcta de `evals/enrich.json`, una llamada); `GET /lexemes/:id` con sus dos sentidos y segunda petición desde la base; buscar «medico» → Arzt; crear «Ir al médico»; añadir «confiar en» y Arzt; leer con `GET /collections/:id` y `GET /collections/items`; quitar «confiar en»; Ben lee la colección pero añadir, quitar y renombrar dan 404; recorrido de Comunidad de P2. Decisión D063.
- `tests/scripts.test.ts` comprueba los pasos nuevos. `init.sh` no necesitaba cambios.

### Verificación
- `bun run escenario` → 19 OK, ESCENARIO OK, salida 0; `./init.sh` → SMOKE OK; `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 372 OK, 12 saltados; `bun run contract --check` → al día.
- F094 pasa a `true`. Con esto P3 tiene todas sus tareas hechas.

### Notas para la siguiente iteración
- Las fases siguientes que añadan rutas a la demo (P4: cuota y trabajos de IA) pueden ampliar este mismo escenario con pasos nuevos.

## 2026-12-08 — Iteración 14 (eval P3)

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 372 OK, 12 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → 19 OK.
- Peticiones propias con `app.request()` sobre PGlite (diccionario, enriquecimiento, items, límites de validación, propiedad y rutas retiradas) y una muestra de regresión de P0–P2 (login, Comunidad, enlazar, PATCH ajeno, JSON mal formado, borrado en cascada de enlaces): todo correcto.
- Resultado: EVAL_PASS. Informe en `docs/progreso/P3-20261208-2330/README.md`. Ninguna feature vuelve a `false` (F062 sigue en `false` por N011).

### Spec issues
- N012: api-v2.md pide 404 `NOT_FOUND` en las escrituras sobre una colección ajena; las rutas de items usan `COLLECTION_NOT_FOUND` / `COLLECTION_NOT_REMOVE` (D051, por N006).
- N013: «sein» (verbo) no puede entrar por enrich porque el lema coincide con el posesivo sembrado (pasos 2 y 3 de la spec).

### Needs Carlos
- Responder N012 y N013.

## 2026-12-08 — Iteración 15 (build T036)

### Cambios
- Migración `drizzle/0012_ai_control.sql` (generada con drizzle-kit desde `src/db/models/ai.ts`): `ai_usage`, `ai_cache`, `ai_jobs`, `maintenance_runs` y `ai_brake` (freno global, una fila), con los enums `ai_quota_function` y `ai_job_status`.
- `src/ai/config.ts` con todas las constantes de la arquitectura (cuotas, caché, tamaño de la base, frases, chat, bloqueo y reintentos de trabajos, mantenimiento).
- `src/ai/reset-time.ts` (día del Pacífico y siguiente medianoche en UTC, con cambios de horario), `src/lib/clock.ts` (reloj simulable), `src/ai/brake.ts` (solo lectura del freno), `src/ai/quota.ts` (`reserve` atómico, `release`, `consume`, `summary`).
- `GET /ai/quota` (`ai.router.ts`, `ai.controller.ts`) en el contrato; sale de `PENDING_V2_ROUTES`. Decisiones D064–D066.
- Tests: `tests/ai/quota.test.ts` nuevo; ajustados `cutover`, `routes`, `examples` y `security` por las tablas y la ruta nuevas.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 391 OK, 11 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F095 (a nivel de módulo) y F097 pasan a `true`.

### Notas para la siguiente iteración
- T037/T038: usar `aiQuota.consume()` para gastar cuota y `clock.now()` para el tiempo; el freno se activa escribiendo la fila de `ai_brake` con `nextQuotaReset(now)` y se lee con `aiBrakeState.isAvailable()`.
- `POST /ai/chat` (T051) debe probar de nuevo AC-IA-01 por la ruta.

## 2026-12-08 — Iteración 16 (build T037)

### Cambios
- `src/ai/cache.ts`: caché global (`cacheKey` SHA-256 con `node:crypto`; `aiCacheStore.get` suma `hits` y actualiza `last_used_at`; `set`; `trim(max)` conserva las más usadas, para el mantenimiento de T039).
- `src/ai/functions.ts`: `defineAiFunction` (función de IA como datos: modelos, cuota, esquema de salida, prompt, partes de la clave de caché) y `runAiFunction` (caché → freno → cuota → llamada validada con un reintento → caché; devuelve la unidad si falla). `AiBadResponseError` (502).
- `src/ai/brake.ts`: `AiUnavailableError` (503 `AI_UNAVAILABLE`) y `assertAvailable()`. Decisiones D067–D068.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 402 OK, 11 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F096 pasa a `true` (`tests/ai/functions.test.ts`).

### Notas para la siguiente iteración
- T038: activar el freno cuando `executeWithFallback` agote todos los modelos por `RESOURCE_EXHAUSTED` (escribir `ai_brake` con `nextQuotaReset`); `runAiFunction` ya lo comprueba con `aiBrakeState.assertAvailable()`. `POST /words/enrich` aún llama a `geminiClient` directamente: debe comprobar el freno también.
- Chat, revisión, correcciones y colecciones con IA se definen con `defineAiFunction` y se ejecutan con `runAiFunction`.

## 2026-12-08 — Iteración 17 (build T038)

### Cambios
- `src/ai/client.ts`: `executeWithFallback` comprueba el freno antes de llamar (503 `AI_UNAVAILABLE` sin Gemini) y, si todos los modelos vivos de la lista responden `RESOURCE_EXHAUSTED` (cuota diaria; los límites `PerMinute` no cuentan), activa el freno hasta la siguiente medianoche del Pacífico y borra los enfriamientos en memoria de esos modelos.
- `src/ai/brake.ts`: `aiBrakeState.activate()` (upsert de la fila de `ai_brake`); mensaje alineado con `error-ai-unavailable.json`.
- `POST /words/enrich` propaga `AI_UNAVAILABLE` (antes cualquier fallo de IA acababa en 404) y declara el 503 en el contrato (`aiUnavailable` compartido en `routes.ts`).
- `GET /status` incluye `ai.available`. Decisiones D069–D070.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 406 OK, 11 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F098 pasa a `true` (`tests/ai/brake.test.ts`).

### Notas para la siguiente iteración
- T039: con el freno activo, `geminiClient` lanza `AiUnavailableError`; el trabajador debe capturarla y devolver el trabajo a `queued` con `run_after = nextQuotaReset(clock.now())` sin sumar intento (AC-IA-08).
- Las rutas con IA nuevas añaden `...aiUnavailable` a sus respuestas en `src/contract/routes.ts`.
- Tests que fuercen errores de modelos con el cliente compartido dejan enfriamientos de 65 s en memoria: usar `new GeminiClient()`.

## 2026-12-08 — Iteración 18 (build T039)

### Cambios
- `src/ai/jobs/store.ts` (`aiJobsStore`): toma el siguiente trabajo en un solo `UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED)` (queued con `run_after` vencido o running con `locked_until` vencido), lo bloquea 5 min y cuenta el intento; `complete`, `retry`, `defer`, `fail` solo tocan la ejecución que lo tomó; `nextReadyAt` para el temporizador.
- `src/ai/jobs/registry.ts` (mapa `kind → handler`) y `src/ai/jobs/worker.ts` (`JobWorker`/`jobWorker`): sin sondeo; se despierta al encolar, al arrancar y con un único temporizador; reintentos 30 s / 2 min / 10 min hasta 3 intentos; con `AiUnavailableError` vuelve a `queued` en el reinicio de la cuota sin gastar intento.
- `src/ai/background.ts` + una llamada en `index.ts` tras las migraciones (D027). `outsideTransaction` en `src/lib/client.ts` y en el cliente PGlite. `errorMessage` compartido en `src/lib/utils.ts`.
- Decisiones D071–D073.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 416 OK, 11 saltados; `bun run contract --check` → al día; `bun test tests/production-client.test.ts` → 3 OK; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F099–F102 pasan a `true` (`tests/ai/jobs.test.ts`).

### Notas para la siguiente iteración
- T040: añadir el mantenimiento en `startAiBackgroundWork()` (sin esperar); borrar `ai_jobs` en `done`/`failed` con `updated_at` de más de 7 días.
- Colecciones con IA y frases: registrar su handler con `jobHandlers.register` (por ejemplo desde un módulo importado por `src/app.ts`) y encolar con `jobWorker.enqueue` fuera de la transacción. `GET /ai/jobs/:id` debe traducir `error` a `NO_VALID_WORDS`/`AI_FAILED`.

## 2026-12-08 — Iteración 19 (build T040)

### Cambios
- `src/ai/maintenance.ts` (`Maintenance`/`maintenance`): `runIfDue()` ejecuta si no hay `maintenance_runs` o la última tiene más de 24 h; borra `ai_usage` de más de 7 días (día del Pacífico), `ai_jobs` `done`/`failed` con `updated_at` de más de 7 días, recorta `ai_cache` con `aiCacheStore.trim()`, llama a los ganchos de `registerCleanup(nombre, fn)` y guarda el resumen en `maintenance_runs`. Se lanza sin esperar desde `startAiBackgroundWork()`.
- `src/ai/storage.ts`: `databaseStorage.size()` (`pg_database_size`) e `isDatabaseNearLimit()` (uso ≥ 0,70).
- `GET /status`: `database` gana `sizeBytes`, `limitBytes` y `usage` (contrato regenerado). `/health` sigue sin consultas. Decisiones D074–D075.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 426 OK, 11 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK; `tests/production-client.test.ts` → 3 OK.
- F103 y F104 pasan a `true` (`tests/ai/maintenance.test.ts`, `tests/api/status.test.ts`).

### Notas para la siguiente iteración
- Frases (specs/frases.md): registrar la limpieza de frases huérfanas con `maintenance.registerCleanup("orphanSentences", fn)` y frenar la generación con `isDatabaseNearLimit()`.

## 2026-12-09 — Iteración 20 (build T041)

### Cambios
- `src/db/models/overrides.ts` + `drizzle/0013_user_overrides.sql`: tabla `user_overrides` (PK `(user_id, lexeme_id)`, `patch` jsonb, cascada con usuario y lexema).
- `src/services/override-patch.ts`: tipo `OverridePatch`, `mergePatches` (acumula PUT sucesivos) y `prunePatch` (solo lo que difiere de la versión global).
- El mapeador (`lexeme.mapper.ts`) aplica el patch opcional en `toLexeme`, `toLexemeHeader`, `toSense` y `toCollectionItem`; `findOverrides()` en `lexeme-records.ts` lo carga para `findLexemes` (búsqueda, lexema por id, enriquecimiento) y para los items de colecciones (`getItems` ahora recibe el usuario).
- `src/services/overrides.service.ts`, `overrides.controller.ts`, `validators/overrides.validator.ts`: `PUT /lexemes/:id/override` (fusiona, valida con `validateLexeme`, 400 `INVALID_OVERRIDE`) y `DELETE /lexemes/:id/override` (borra el patch y los sentidos privados sin colección). Contrato regenerado; las dos rutas salen de `PENDING_V2_ROUTES`.
- Decisiones D076–D078.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 450 OK, 10 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F106, F107, F108 y F112 pasan a `true` (`tests/api/overrides.test.ts`).

### Notas para la siguiente iteración
- T042 (`POST /lexemes/:id/override/ai`): reutilizar `mergePatches`/`prunePatch` y la validación de `overridesService.save`; los sentidos privados nuevos se crean con `owner_user_id`. El borrado de privados sin colección ya está en `overridesService.remove`.

## 2026-12-09 — Iteración 21 (build T042)

### Cambios
- `POST /lexemes/:id/override/ai` (`overridesService.rework`): función de IA `overrideAiFunction` en `src/ai/override.ts` (fn `corrections`, cuota `rework`, sin caché) con `buildOverrideAiRequest` (prompt de sistema del enriquecimiento + versión actual del usuario + comentario). Las diferencias de gramática y de traducciones/nota de sentidos con el mismo uso van al patch; los sentidos nuevos se crean como privados con `lexemesService.addPrivateSenses`.
- `runAiFunction` admite `check(output, input)`: errores de contenido cuentan como respuesta mala (un reintento, luego 502 y se devuelve la unidad).
- `overridesService`: `loadForUpdate` y `storePatch` compartidos por PUT y por la IA; la fila de `user_overrides` se guarda con patch vacío mientras el usuario tenga sentidos privados del lexema.
- Contrato regenerado; la ruta sale de `PENDING_V2_ROUTES`; caso en `tests/support/route-cases.ts`. Decisiones D079–D081.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 465 OK, 9 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F109, F110 y F111 pasan a `true` (`tests/api/override-ai.test.ts`).

### Notas para la siguiente iteración
- Fase P4 completa. Las siguientes funciones de IA (colecciones, revisión, chat) pueden usar `check` en `defineAiFunction` para validar contenido con reintento.

## 2026-12-09 — Iteración 22 (eval P4)

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 465 OK, 9 saltados, 0 fallos; `bun run contract --check` y `seed:closed-classes --check` al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- Pruebas por HTTP con la app sin red y el Gemini falso (`docs/progreso/P4-20261209-0015/pruebas-http.*`): correcciones manuales y con IA aisladas por usuario (diccionario, búsqueda, colección propia vista por otro), bordes de validación (400 / `INVALID_OVERRIDE`), 502 sin gastar cuota, 503 con el freno y 0 llamadas a Gemini, vuelta tras el reinicio, `/status` y `/ai/quota` con `available: false`.
- Playwright no conectó; no hace falta para una API.

### Resultado
- P4 aprobada: los 18 criterios pasan; ninguna feature vuelve a `false`. Informe en `docs/progreso/P4-20261209-0015/README.md`.

### Notas para la siguiente iteración
- Observaciones menores sin tarea (ver informe): unidad de `rework` gastada si falla el guardado tras una respuesta válida de la IA; sentido privado conservado tras `DELETE` sigue visible con `overridden: false`.

## 2026-12-09 — Iteración 23 (build T043)

### Cambios
- Retomado el trabajo sin commit de una iteración interrumpida (revisado y completo).
- `src/validators/ai.validator.ts`: `aiCollectionSchema` (exactamente uno de `topic` 3–120 y `text` 20–1500, `size` 10/20/30) y `aiJobIdParamSchema`.
- `src/services/ai-jobs.service.ts`: `requestCollection` (freno 503 → reserva cuota `collections` 429 → `jobWorker.enqueue("collection", …)`, devuelve la unidad si falla el encolado) y `get` (404 si es de otro usuario; forma `AiJob`).
- `POST /ai/collections` (202 `{ jobId }`) y `GET /ai/jobs/:id` en router, controlador y contrato; salen de `PENDING_V2_ROUTES`; casos en `route-cases.ts`. Decisiones D082–D083.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 490 OK, 5 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F113, F119 y F120 pasan a `true` (`tests/api/ai-collections.test.ts`).

### Notas para la siguiente iteración
- Aún no hay handler para el tipo `collection`: el worker marca esos trabajos `failed` (`UNKNOWN_KIND`, publicado como `AI_FAILED`). T044 debe registrarlo con `jobHandlers.register(COLLECTION_JOB_KIND, …)` (payload `CollectionJobPayload`, resultado `{ collectionId }`, ver `ai-jobs.service.ts`).

## 2026-12-09 — Iteración 24 (build T044)

### Cambios
- Handler del trabajo `collection` (`src/services/collection-job.ts`, registrado en `ai-jobs.service.ts`): una llamada con `collectionAiFunction` (`src/ai/collection.ts`, prompt `src/ai/prompts/collection.ts`, esquema `src/ai/schemas/collection.ts`), validación por entrada sin reintento, `saveMany`, quita los sentidos que el usuario ya tiene en colecciones propias, crea la colección con los `size` primeros (`collectionsService.createWithItems`, que pasa por `addItems` y `onSensesAdded`).
- Idempotencia: `{ collectionId }` se guarda en `ai_jobs.result` en la misma transacción (`aiJobsStore.saveResult`); al repetirse se devuelve sin IA.
- `JobFailedError(code)` en el registro: el trabajador marca `failed` al momento (NO_VALID_WORDS, AI_FAILED). Al fallar del todo se devuelve la unidad de `collections`.
- Prompt de enriquecimiento partido en `LEXICOGRAPHER_ROLE` + `LEXEME_RULES` (texto final idéntico) para compartir reglas. Decisiones D084–D086.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 502 OK, 5 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F114–F118 y F121 pasan a `true` (`tests/api/ai-collection-job.test.ts`).

### Notas para la siguiente iteración
- `tests/support/collection-ai.ts` tiene respuestas falsas de colección (`collectionAnswer`, `medicalEntries`, `nounEntry`, `verbEntry`); el escenario (AC-COLIA-10) puede usarlas.

## 2026-12-09 — Iteración 25 (build T045)

### Cambios
- `scripts/escenario.ts`: tres pasos nuevos de P5 (AC-COLIA-10). Anna pide «ir al médico» (10) con `POST /ai/collections` y el Gemini falso respondiendo `collectionAnswer(medicalEntries())`; consulta `GET /ai/jobs/:id` cada 50 ms (máximo 10 s) hasta `done`; lee la colección con `GET /collections/:id` (título de la IA, 10 palabras, `owner: true`).

### Verificación
- `bun run escenario` → los pasos nuevos en OK, ESCENARIO OK (salida 0); `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 502 OK, 5 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK.
- F122 pasa a `true`.

### Notas para la siguiente iteración
- P5 tiene sus 3 tareas hechas: toca la evaluación de P5.

## 2026-12-09 — Iteración 26 (evaluación P5)

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 502 OK, 5 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- Pruebas propias por HTTP (app en memoria): validaciones 400, 401, 404 de otro usuario, size 20 (26 entradas pedidas), todo ya en colecciones → NO_VALID_WORDS con la unidad devuelta, título largo recortado, respuesta rota → AI_FAILED, cuota correcta.
- Las 10 features de P5 siguen en `true`. Informe en `docs/progreso/P5-20261209-0159/README.md`. Resultado: aprobada.

### Notas para la siguiente iteración
- Detalle menor sin tarea: un trabajo cuyo último intento se cae con el servicio se marca `failed` (worker, `attempts > JOB_MAX_ATTEMPTS`) sin devolver la unidad de `collections`.

## 2026-12-09 — Iteración 27 (build T046)

### Cambios
- Tablas `sentences` y `sentence_senses` (`src/db/models/sentences.ts`, migración `drizzle/0014_sentences.sql`): cascada desde frase y sentido, `accepted` con 1–4 elementos, `served_count` a 0.
- `src/ai/validate/sentence.ts`: `fillTemplate()` (regla de rellenado de `specs/api-v2.md`), `sameAnswer()` (comprobador de igualdad con `normalizeText`) y `validateSentence(draft, requested)` con todas las reglas de `specs/frases.md` como lista de datos. Las constantes de frases ya estaban en `src/ai/config.ts` (T036). Decisión en `plan.json`.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 530 OK, 5 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F125 pasa a `true` (las tres frases de `sentences.json` validan tal cual).

### Notas para la siguiente iteración
- El trabajo `sentences` debe pasar a `validateSentence` el sentido pedido con `pos`, `lemma` y `forms` (formas del adjetivo/adverbio, etc.) y usar `sameAnswer` también en `POST /ai/review`.

## 2026-12-09 — Iteración 28 (build T047)

### Cambios
- Trabajo `sentences` (`src/services/sentences-job.ts`): `onSensesAdded` encola, en lotes de 10, los sentidos con menos de 3 frases que no estén ya en un trabajo pendiente; el handler hace una llamada por lote (prompt `src/ai/prompts/sentences.ts`, salida `src/ai/schemas/sentences.ts`, función `sentences` sin cuota ni caché), valida cada frase con `validateSentence` y guarda solo las válidas (sin reintento) respetando 6 por sentido, `MAX_SENTENCES` e `isDatabaseNearLimit()`.
- Acceso a datos en `src/services/sentence-bank.ts` (cuentas por sentido, total, datos del sentido para el prompt y la validación, guardar).
- `afterCommit()` en `src/lib/transaction.ts` (exportado por los dos clientes): `jobWorker.enqueue` despierta al worker tras el commit, así un trabajo encolado dentro de una transacción ya es visible.
- Tests de colecciones con IA y escenario: cuentan solo las llamadas de la función de colecciones (`fakeGemini.callsWith()`), porque añadir sentidos ahora también lanza trabajos de frases.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 541 OK, 5 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F123 y F127 pasan a `true` (`tests/ai/sentences-job.test.ts`).

### Notas para la siguiente iteración
- `GET /sentences` puede reencolar los de `preparing` con `enqueueSentences()` (ya filtra los que están en cola). Las sustituciones (rotación) deben saltarse `generationStopped()`.
- Respuestas falsas de frases: `tests/support/sentence-ai.ts` (`sentencesAnswer`, `validSentence`, `sentenceCalls`).
