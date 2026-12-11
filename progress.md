# Progreso del bucle

<!-- Older entries: docs/diario/<yyyy-mm>.md (the bucle script moves them there). -->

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

## 2026-12-09 — Iteración 29 (build T048)

### Cambios
- `GET /sentences?collectionIds=` (1–20): router, controlador, validador (`uuidListQuery` compartido con `GET /collections/items` en `src/validators/common.ts`) y servicio `src/services/sentences.service.ts`. Devuelve las frases de los sentidos de esas colecciones una sola vez, suma 1 a `served_count`, calcula `preparing` y, en la misma transacción, reencola los que faltan (`enqueueSentences`) y las frases con más de 200 usos (`enqueueRotation`). Sin IA ni cuota. Contrato: `SentenceList` y la ruta; `GET /sentences` sale de `PENDING_V2_ROUTES`.
- Rotación: trabajo `sentence-rotation` en `src/services/sentences-job.ts` (validación compartida con `sentences` en `acceptGenerated`); la nueva se guarda y la vieja se borra solo si la nueva valida, también cerca del límite de la BD.
- Limpieza: gancho de mantenimiento `orphanSentences` (`sentenceBank.removeOrphans()`), registrado al cargar `sentences.service.ts`.
- Decisiones D090 y D091.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 553 OK, 4 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F124, F126, F128 y F129 pasan a `true` (`tests/api/sentences.test.ts`).

### Notas para la siguiente iteración
- Tests que necesiten ver un trabajo aún en cola: `holdWorker()` en `tests/api/sentences.test.ts` (espía `jobWorker.wake` y lo suelta después).
- El escenario (AC-FRASES-11) puede leer `GET /sentences` tras `jobWorker.idle()`.

## 2026-12-09 — Iteración 30 (build T049)

### Cambios
- `POST /ai/review` (`src/services/review.service.ts`, controlador y validador en `ai.*`): respuesta igual (normalizada, `sameAnswer`) a una aceptada → `correct: true` sin IA ni cuota; si no, función de IA `review` (`src/ai/review.ts`: flash-lite primero, cuota `rework`, caché global por frase y respuesta normalizada; prompt `src/ai/prompts/review.ts`, salida `src/ai/schemas/review.ts` con explicación ≤ 140). Si es correcta y hay menos de 4 aceptadas, se añade (`sentenceBank.addAccepted`, UPDATE condicional). 404 si la frase no existe; 429 y 503 vienen de `runAiFunction`.
- Contrato: ruta `POST /ai/review` y esquema `AiReview`; sale de `PENDING_V2_ROUTES`. Caso en `tests/support/route-cases.ts`. Decisión D092.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 569 OK, 3 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F130, F131 y F132 pasan a `true` (`tests/api/ai-review.test.ts`).

### Notas para la siguiente iteración
- Para probar la caché de review con otra persona hace falta que la primera respuesta no se añada (frase con 4 aceptadas o respuesta incorrecta): si se añade, la siguiente coincide con una aceptada y no llega a la caché.

## 2026-12-09 — Iteración 31 (build T050)

### Cambios
- `scripts/escenario.ts`: tres pasos nuevos de P6 (AC-FRASES-11). Anna crea la colección «En la estación», añade Bus, warten y Zug con el Gemini falso respondiendo `sentencesAnswer`, el escenario espera con `jobWorker.idle()` (una sola llamada de frases para los tres sentidos) y lee `GET /sentences`: 3 frases por sentido, `preparing` vacío y ninguna llamada nueva a la IA.
- Los trabajos de frases lanzados por pasos anteriores fallan (el Gemini falso responde otra cosa) y dejan un aviso en el log; no afecta a los pasos.

### Verificación
- `bun run escenario` → ESCENARIO OK (salida 0); `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 569 OK, 3 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK.
- F133 pasa a `true`.

### Notas para la siguiente iteración
- P6 queda completa (5/5 tareas).

## 2026-12-09 — Iteración 32 (eval P6)

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 569 OK, 3 saltados, 0 fallos; `bun run contract --check` y `seed:closed-classes --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- Sondeo HTTP propio sobre la app en memoria (26 sentidos → 3 llamadas y 78 frases; lectura sin repetir y `served_count` +1; review igual/nueva/404/400; limpieza tras quitar un sentido y tras borrar la colección): todo correcto.
- F123–F133 siguen en `true`; sin tareas nuevas. Informe: `docs/progreso/P6-20261209-0238/README.md`.

### Notas para la siguiente iteración
- Observación menor sin tarea: la validación de frases no exige hueco `P`/`R` para verbos con preposición o reflexivos (la especificación solo lo pide en el prompt).
- El MCP de Playwright no conectó; no hace falta para esta API sin interfaz.

## 2026-12-09 — Iteración 33 (build T051)

### Cambios
- `POST /ai/chat`: validador `aiChatSchema` (texto 1–300, `previous` opcional con text ≤ 300 y answer ≤ 1500), servicio `src/services/chat.service.ts` y dos funciones de IA como datos en `src/ai/chat.ts` (cuota `chat`, flash-lite primero, caché por modo y texto normalizado solo sin `previous`; explain rechaza más de 120 palabras con `check`). Prompts en `src/ai/prompts/chat.ts` (inglés, ≤ 300 palabras, `maxOutputTokens` 500) y esquemas de salida en `src/ai/schemas/chat.ts`.
- Contrato: ruta `POST /ai/chat` con `AiChat` (unión por `mode` de `AiChatTranslate` y `AiChatExplain`) y `AiChatWord`; sale de `PENDING_V2_ROUTES`; caso en `tests/support/route-cases.ts`; los tests de contrato cuentan 22 rutas protegidas. Decisión D093.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 594 OK, 0 fallos; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F134–F140 pasan a `true`; F095 probado también sobre la ruta real (`tests/api/ai-chat.test.ts`).

### Notas para la siguiente iteración
- Queda la otra tarea de P7.

## 2026-12-09 — Iteración 34 (build T052)

### Cambios
- `tests/contract/examples.test.ts`: la lista de rutas v2 ya no está escrita a mano; se extrae de la sección «Rutas» de `specs/api-v2.md` (vigentes y retiradas por separado). Tests nuevos: todas las vigentes están en el contrato, ninguna de las 9 retiradas lo está, `PENDING_V2_ROUTES` está vacío y ningún ejemplo se salta.
- `tests/support/chat-ai.ts`: respuestas falsas del minichat (salida de IA de los ejemplos compartidos, textos de prueba y `chatCalls(mode)`), compartidas por `tests/api/ai-chat.test.ts` y el escenario.
- `scripts/escenario.ts`: dos pasos de P7: traducir «Mañana tengo que llamar al médico.» (1 llamada, cuota chat +1) y repetirla (`cached: true`, sin Gemini ni cuota).

### Verificación
- `bun run escenario` → ESCENARIO OK; `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 596 OK, 0 fallos, 0 saltados; `bun run contract --check` → al día; `./init.sh` → SMOKE OK.
- F062 pasa a `true`; F063 sigue en `true`.

### Notas para la siguiente iteración
- P7 queda completa (2/2 tareas); toca evaluarla.

## 2026-12-09 — Iteración 35 (eval P7)

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 596 OK, 0 fallos; `bun run contract --check` y `seed:closed-classes --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- Sondeo HTTP propio de `POST /ai/chat` (translate, explain, caché con mayúsculas/espacios/signo final, previous sin caché, 400 de límites, 401, 502 con cuota intacta, 503 con freno y caché que sigue sirviendo): todo correcto.
- F134–F140 siguen en `true`; sin tareas nuevas. Informe: `docs/progreso/P7-20261209-0253/README.md`.

### Notas para la siguiente iteración
- Observación menor sin tarea: las respuestas de caché devuelven las claves en otro orden (jsonb); no afecta al contrato.
- El MCP de Playwright no conectó; no hace falta para esta API sin interfaz.

## 2026-12-09 — Iteración 36 (plan)

### Cambios en las specs
- `specs/api-v2.md` (commit d55bf5e): `POST /collections` (201) y `PATCH /collections/:id` (200) responden con la forma del detalle `{ collection, items }`; ejemplos nuevos `collection-create.json` y `collection-update.json`. No hay criterios nuevos ni cambiados: lo cubren AC-CONTRATO-09/10 (F-ya existentes, en `true`).
- El código ya lo hacía desde T031 (D039): el contrato declara `CollectionDetail` en las dos rutas y los mensajes coinciden con los ejemplos.

### Verificación
- `env -u DATABASE_URL bun test` → 598 OK, 0 fallos (los dos ejemplos nuevos validan contra el contrato y los tests de API de esas rutas comparan claves con ellos); `bun run typecheck` → 0.

### FEEDBACK.md
- Vacío; nada que procesar.

### Plan
- Sin tareas ni features nuevas: 52 tareas hechas, 0 pendientes, 140 features en `true`.
- Siguen abiertos N008–N012 (esperan a Carlos).

### Needs Carlos
- Los mismos de antes: N008 (mensajes de authGuard en español), N009–N011 (lecturas elegidas de las specs) y N012 (código 404 de las rutas de items).

## 2026-12-09 — Iteración 37 (plan)

### Cambios en las specs
- `specs/api-v2.md` (commit b03e88e): sección nueva «Rutas de la v1 que siguen igual» con 8 ejemplos compartidos (`users-login`, `users-register`, `users-pow-challenge`, `collections-list`, `collection-delete`, `community`, `community-save`, `community-unsave`). No hay criterios nuevos ni cambiados.

### Verificación
- `env -u DATABASE_URL bun test` → 605 OK, 1 fallo: `tests/contract/examples.test.ts` exige que la ruta de cada ejemplo esté en la sección «Rutas» y `POST /users/login` no lo está. Los 8 ejemplos nuevos validan contra el contrato y los tests de API de esas rutas ya comparan claves con ellos (pasan).

### Plan
- F062 (AC-CONTRATO-08) vuelve a `false` por ese test.
- Tarea nueva T053 (P7): el test lee también la sección de rutas v1 a partir de los archivos que nombra. Decisión D094.

### FEEDBACK.md
- Vacío; nada que procesar.

### Needs Carlos
- Siguen abiertos N008–N012, sin cambios.

## 2026-12-09 — Iteración 38 (build T053)

### Cambios
- `tests/contract/examples.test.ts`: la sección «Rutas» se corta ahora en «Rutas de la v1 que siguen igual»; de esa sección se toman los archivos de ejemplo que nombra y sus `route` forman la lista de rutas v1. Un ejemplo vale si su ruta es v2 o una de esas. Test nuevo: los 8 archivos existen, sus 8 rutas están en el contrato y ninguna es retirada; las retiradas siguen en 9. Sin cambios de producto.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 607 OK, 0 fallos; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F062 vuelve a `true`.

### Needs Carlos
- Siguen abiertos N008–N012, sin cambios.

## 2026-12-09 — Iteración 39 (eval P7, segunda vuelta)

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 607 OK, 0 fallos; contrato y clases cerradas al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- Sondeo HTTP en memoria: minichat (forma, caché, límites, 502, cuota), `POST`/`PATCH /collections` con forma de detalle y las 8 rutas v1 con ejemplo: claves y estados iguales a los ejemplos.
- Informe: `docs/progreso/P7-20261209-2038/README.md`. Resultado: pasa.

### Spec issues
- N014: 6 ejemplos v1 nuevos (login, pow, lista, comunidad, save, unsave) traen un `message` distinto del de la v1. Se mantienen los de la v1 (api-v2.md manda: «siguen igual»); `apiRequest()` no compara mensajes, así que los tests no lo ven.

### Needs Carlos
- N014 (nuevo) y N008–N012.

## 2026-12-10 — Iteración 40 (plan)

### Cambios en las specs
- Commit 90c871c: spec nueva `colecciones-ia-ampliar.md` y fase P8 en el roadmap (ampliar una colección propia con IA en tandas de 10/20/30 y pista opcional). `api-v2.md`: ruta `POST /ai/collections/:id/expand` y `AiJob` con `kind: "expand"` y `addedCount`. Ejemplos nuevos `ai-expand-accepted.json` y `ai-job-expand-done.json`; `ai-job-done.json` y `ai-job-running.json` ganan `addedCount`.

### Verificación
- `env -u DATABASE_URL bun test` → 20 fallos, todos por los ejemplos cambiados (claves de `AiJob` sin `addedCount` y la ruta de ampliar sin contrato).

### Plan
- Fase P8 añadida. Features F141–F151 (AC-AMPLIAR-01 a 11).
- F062, F063 (AC-CONTRATO-08/09) y F120 (AC-COLIA-08) vuelven a `false` por esos fallos.
- Tareas: T054 (contrato de AiJob con `addedCount` y `kind` expand; el trabajo collection guarda `addedCount`), T055 (handler del trabajo expand, con lo común a collection extraído), T056 (ruta, validación, 404/429/503 y paso del escenario).
- Decisiones D095 (addedCount null en trabajos antiguos) y D096 (cuota devuelta si expand falla).

### FEEDBACK.md
- Vacío; nada que procesar.

### Spec issues
- N015: la spec no dice si la cuota se devuelve cuando el trabajo expand falla; lectura elegida: sí, como en crear colección.

### Needs Carlos
- Siguen abiertos N008–N014, más N015.

## 2026-12-11 — Iteración 41 (build T054)

### Cambios
- Contrato: `AI_JOB_KINDS` gana `expand`; `AiJob` gana `addedCount` (entero ≥ 0 o null). `contract/openapi.json` regenerado.
- `collection-job.ts`: el resultado guarda `addedCount` (sentidos de la colección creada); al repetir el trabajo devuelve el resultado guardado entero.
- `ai-jobs.service.ts`: `addedCount` solo cuando el trabajo está `done` y lo tiene guardado; null en los demás estados y en trabajos antiguos (D095).
- `POST /ai/collections/:id/expand` queda en `PENDING_V2_ROUTES` hasta T056: el registro del contrato debe ser igual a las rutas montadas (AC-CONTRATO-03). Los tests de cierre aceptan otra vez rutas pendientes con su tarea; el ejemplo de 202 y `ai-job-expand-done.json` se validan contra sus componentes.
- Tests nuevos/actualizados de `GET /ai/jobs/:id` con `addedCount` (done, en curso, fallido, trabajo antiguo) y del trabajo collection (`addedCount` 10 y 9).

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 612 OK, 1 saltado (ejemplo de la ruta pendiente), 0 fallos; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F062, F063, F120 y F149 → `true`.

### Notas para la siguiente iteración
- T056 debe declarar la ruta en `src/contract/routes.ts`, montarla y quitarla de `PENDING_V2_ROUTES`. El `collectionId` de un trabajo expand debe salir desde que se acepta (hoy `toAiJob` lo toma solo del resultado).

### Needs Carlos
- Siguen abiertos N008–N015, sin cambios.

## 2026-12-12 — Iteración 42 (build T055)

### Cambios
- Trabajo `expand` (`src/services/expand-job.ts`), registrado en `jobHandlers` junto a `collection` (`ai-jobs.service.ts`, con `EXPAND_JOB_KIND`, `ExpandJobPayload` y `ExpandJobResult`).
- Lo común con `collection-job.ts` extraído a `src/services/ai-collection-jobs.ts` (`validDrafts`, `askCollectionAi`, `runCollectionAiJob`: idempotencia y devolución de cuota en el fallo final).
- Prompt `src/ai/prompts/expand.ts` (título, descripción, lemas existentes, pista, `ceil(size*1,3)` entradas nuevas) con `COLLECTION_ENTRY_RULES` compartidas; función `src/ai/expand.ts`; esquema `ExpandOutputSchema` (solo `entries`).
- `EXPAND_MAX_LEMMAS = 500` en `src/ai/config.ts`; `collectionsService.findOwnedSummary()` da título, descripción y lemas (más recientes primero).
- Decisiones D098 y D099.

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 624 OK, 1 saltado, 0 fallos (12 nuevos en `tests/ai/expand-job.test.ts`); `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK.
- F143–F147 y F150 → `true`.

### Notas para la siguiente iteración
- T056: la ruta encola `EXPAND_JOB_KIND` con `{ collectionId, size, hint }` tras reservar la unidad `collections`; `toAiJob` debe leer `collectionId` también del payload del trabajo expand (hoy solo del resultado).

### Needs Carlos
- Siguen abiertos N008–N015, sin cambios.

## 2026-12-12 — Iteración 43 (build T056)

### Cambios
- Ruta `POST /ai/collections/:id/expand`: validador `aiExpandSchema` (size 10|20|30, hint 3–120 recortada o null, objeto estricto), controller `expandCollection`, servicio `aiJobsService.requestExpand`: colección propia o 404 `NOT_FOUND` antes de todo; después freno (503), cuota `collections` (429, compartida con crear) y encolado `expand` con `{ collectionId, size, hint }` (paso común `enqueueCollectionsJob`).
- `collectionsService.isOwned()` reutilizado también en `addItems` y `removeItem`.
- `GET /ai/jobs/:id`: un trabajo expand da su `collectionId` desde que se acepta (payload).
- Contrato declarado y `contract/openapi.json` regenerado; ruta quitada de `PENDING_V2_ROUTES` (ya no queda ninguna).
- Escenario: pasos «ampliar la colección en 10» y «leer la colección ampliada» (13 sustantivos nuevos en `MORE_MEDICAL_NOUNS` de `tests/support/collection-ai.ts`). Corregido el sondeo del paso de IA que esperaba `pending` en vez de `queued`.
- Decisión D100 (orden de las comprobaciones).

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 645 OK, 0 fallos (16 nuevos en `tests/api/ai-expand.test.ts`, 2 casos en `route-cases.ts`); `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK con el paso de ampliar.
- F141, F142, F148 y F151 → `true`. P8 completa: toca evaluarla.

### Needs Carlos
- Siguen abiertos N008–N015, sin cambios.

## 2026-12-12 — Iteración 44 (eval P8)

### Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 645 OK, 0 fallos; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK con los pasos de ampliar.
- Sondeo HTTP propio de `POST /ai/collections/:id/expand` (400 en cuerpo vacío, id no uuid, size texto, hint corta tras recortar y clave extra; 401; 404 ajena e inexistente; 202 y `done` con `addedCount` 10 y luego 3 con las mismas entradas; cuota `collections` +1 por petición).
- F141–F151 se mantienen en `true`. Muestra de regresión P0–P7: suite y escenario.

### Resultado
- EVAL_PASS. Informe en `docs/progreso/P8-20261212-0016/README.md`.

### Needs Carlos
- Siguen abiertos N008–N015, sin cambios.
