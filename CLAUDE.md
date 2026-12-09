# Deutsch Lektion Manager (backend)

REST API for Carlos's German vocabulary Unity app (`CFloresMi93/deutsch-lektion-manager-unity`): users, lexemes and senses with grammar data, collections, community and Gemini-based AI features (v2 from P3). Specs in `specs/` (source of truth, never edit). Built by the bucle loop: `plan.json`, `features.json`, `progress.md`, `FEEDBACK.md`.

## Layout
- `index.ts`: startup (migrations + `Bun.serve`). Only allowed change: one call that starts the AI job worker and maintenance after migrations (P4, D027).
- `src/app.ts`: Hono app and routers. `src/routers/` -> `src/controllers/` (validate + respond) -> `src/services/` (DB access; no SQL in controllers).
- `src/validators/` (Zod 4 input schemas, `env.ts`), `src/middlewares/auth.middleware.ts` (`authGuard`, header `x-api-key`), `src/lib/` (`client.ts` db + `runInTransaction`, `appError.ts`, `logger.ts`), `src/db/models/` (Drizzle schema).
- `drizzle/`: SQL migrations, in git. From P3 the schema changes per `specs/modelo-datos.md` (and the tables of `ia-control.md`, `correcciones.md`, `frases.md` in their phases). Generate them with drizzle-kit from `src/db/models/` (`bun run db:generate`; `drizzle.config.ts` imports `src/validators/env.ts`, so set the fake env; generate does not connect). The P3 cutover drops the v1 word/collection tables and keeps `users` and `api_keys`.
- `src/ai/` (P3/P4): everything that talks to Gemini (`client.ts` with `executeWithFallback`, `models.ts`, `config.ts`, `prompts/`, `schemas/`, `validate/`, `quota.ts`, `cache.ts`, `jobs/`). Nothing outside it imports `@google/genai`.
- `src/db/seed/` (P3): closed word classes as data (`closed-classes.ts`).
- `evals/` (P3): enrichment trap cases (`evals/enrich.json`), used by tests with the fake Gemini.
- `specs/api-v2.md` and `specs/ejemplos-api/`: API contract shared with the Unity app (identical in both repos; read-only). Tests validate every example; v2 API tests must match the example keys exactly.
- `src/contract/` (P1): route registry + Zod response schemas; `contract/openapi.json`: generated contract, never served over HTTP.
- `tests/` (P0): `bun test` suites, `tests/preload.ts` (via `bunfig.toml`), `tests/fixtures/`.
- `scripts/`: `migrate.ts` (Carlos only, real DB), `smoke.ts` and `escenario.ts` (P0).

## Commands
- Install: `bun install`
- Typecheck: `bun run typecheck` (added in T001)
- Tests: `bun test`
- Contract: `bun run contract` (regenerate), `bun run contract --check` (exit 1 if stale)
- Closed classes: `bun run seed:closed-classes` regenerates `drizzle/0011_seed_closed_classes.sql` from `src/db/seed/closed-classes.ts`; `--check` exits 1 if stale
- Smoke check: `./init.sh`
- Automatic scenario: `bun run escenario` (PGlite in memory, no network, OK/FALLO per step)
- Run against a real DB: not in the loop. Carlos runs `bun run dev:server` with his own env file.

## Conventions
- Responses `{ message, data }` on success, `{ message, code }` on error (`AppError`, `HTTP_STATUS`). API messages in English.
- Someone else's collection answers 404 on any write (same code/message as PATCH/DELETE today).
- Static routes before `/:id` in routers.
- Every route or response change updates `src/contract/` and regenerates `contract/openapi.json` in the same commit.
- Skills: `hono-app-context` for routers/controllers/services/errors; `apikey-auth` for anything touching `authGuard`, `api_keys` or login.
- Approved new deps (dev only): `@electric-sql/pglite`, `typescript`. Nothing else (v2 adds none: job queue, cache and quotas are PostgreSQL + Drizzle, no Redis/BullMQ/pg-boss; cache hash with `Bun.hash` or `node:crypto`). Contract uses `z.toJSONSchema`, no OpenAPI libs.
- v2 code patterns: AI functions, job kinds (`kind -> handler`) and validations are data/registries; one `Lexeme`/`Sense`/`CollectionItem` mapper for every route; one text-normalization utility.

## Learnings
- Never read `.env` / `dev.env`. Tests and scripts set fake env: `ENV=PROD`, `DATABASE_URL=postgres://test@127.0.0.1:1/test`, `GEMINI_API_KEY=test`.
- `ENV` defaults to `LOC`, which makes `src/lib/logger.ts` use the `pino-pretty` transport, which is not installed: importing the app crashes. Always set `ENV` (PROD or DEV) outside Carlos's machine.
- `postgres()` in `src/lib/client.ts` connects lazily, so importing `src/app.ts` alone opens no connection; `/health` works without a DB.
- Tests: `tests/preload.ts` mocks `src/lib/client.ts` with `tests/support/pglite-client.ts` (PGlite). Clean DB per file: `beforeAll(() => useFreshDatabase())`. Under PGlite, `db.execute()` returns `{ rows }`.
- PoW `DIFFICULTY = 5` in `src/services/pow.service.ts` must not change; tests inject a lower one.
- Lexemes are saved only through `lexemesService.save/saveMany` (`src/services/lexemes.service.ts`: reuse by lemma/pos/signature, new senses appended, invariants -> 422). Tests: v2 seeds in `tests/fixtures/lexemes.ts` (each sense has a `key`); `tests/support/seed.ts` `seedLexemes()` (saves via the service) (`{ senseIds, lexemeIds }`), `createCollection(userId, name, senseIds)` and `addSensesToCollection()`; `tests/support/auth.ts` `createUser()` (known password).
- DB: `lemma_search`/`translations_search` are generated columns calling the SQL functions `search_key`/`search_keys` (`drizzle/0009_search_key_functions.sql`), which must match `searchKey()` of `src/lib/text.ts` (tested in `tests/db/lexemes.test.ts`). drizzle-kit asks interactively when a table or enum is dropped and another created in the same generate: split such changes into two generates.
- Tests: `tests/support/pglite-client.ts` also exports `createDatabase()`, `migrateDatabase(client, folder)` and `useDatabase(client)` for tests on a non-template database (`tests/db/cutover.test.ts`).
- Tests: `@google/genai` is mocked by `tests/support/fake-gemini.ts` (`fakeGemini.calls`, `respondWith()`, `reset()`); real Gemini fetches are blocked. `tests/support/auth.ts` `createUserWithApiKey()` gives `x-api-key` headers. Nested `runInTransaction` is a savepoint everywhere (shared `createTransactionRunner` in `src/lib/transaction.ts`, used by both clients).
- AI calls: `geminiClient.generateText(fn, request)` or `geminiClient.executeWithFallback(fn, op)` from `src/ai/client.ts`; `fn` is a key of `MODELS_BY_FUNCTION` in `src/ai/models.ts` (only place naming models).
- Tests: PoW difficulty is injected with `powService.difficulty = 2` (restore in `afterAll`); `tests/api/register.test.ts` has a `solve()` helper.
- Scripts without a real DB import `scripts/support/offline-app.ts` (fake env, PGlite, fake Gemini, fetch blocked); `mock.module` from `bun:test` also works under plain `bun run`.
- Contract: routes go in `src/contract/routes.ts` through `defineRoute()` (adds validator 400 and authGuard 401/400 itself); response schemas in `src/contract/schemas.ts` are strict objects matching today's JSON. `scripts/contract.ts --check --file <path>` checks another file (tests).
- Contract: response schemas registered in `contractSchemas` (bottom of `src/contract/schemas.ts`) become `components.schemas` + `$ref`; register any new shared shape there.
- Tests: API tests call `apiRequest()` from `tests/support/contract-request.ts` (never `app.request()`): it fails if the route, status or body is not in the contract, so declare new responses in `src/contract/routes.ts` first.
- DB: a fresh migrated database already holds the seeded closed classes (`seeded = true`: mit, zu, auf, an, weil...). Count only `seeded = false` lexemes when a test expects an empty vocabulary; fixture prepositions reuse the seeded lexeme and sense (same translations). Never edit 0011 by hand: change `closed-classes.ts` and regenerate (a deployed migration must not change; add a new data migration instead).
- Contract v2: v2 routes not built yet are listed in `PENDING_V2_ROUTES` (`tests/support/api-examples.ts`); the task that builds one removes it (the example test fails otherwise). `apiRequest()` also compares response keys with the route's example. Named schemas in `namedSchemas` are always published as components.
- Enrichment: prompt `src/ai/prompts/enrich.ts`, output schema `src/ai/schemas/enrich.ts` (any Zod -> Gemini schema via `toGeminiSchema` in `src/ai/schemas/gemini.ts`), validation context from `lexemesService.validationContext()`. `tests/support/enrich-evals.ts` `runEval()` runs an `evals/enrich.json` output through fake Gemini, validation and saving.
- `POST /words/enrich`: `src/services/enrich.service.ts` (database lookup, then AI + validation + one retry per broken entry + closed-class link + `saveMany`). The fake Gemini answers `{ analysis: "", entries: [] }` by default; `tests/api/enrich.test.ts` `respondInTurn()` answers successive calls (first answer, then retries).
- Maintenance (P4): `maintenance.registerCleanup(name, fn)` (`src/ai/maintenance.ts`, fn returns rows removed); DB size via `databaseStorage.size()` / `isDatabaseNearLimit()` (`src/ai/storage.ts`).
- AI control (P4): constants in `src/ai/config.ts`; quotas via `aiQuota.reserve/release/consume/summary` (`src/ai/quota.ts`); Pacific day and reset in `src/ai/reset-time.ts`; time-based rules read `clock.now()` (`src/lib/clock.ts`), tests set `clock.now = () => new Date(...)` and call `clock.reset()` in `afterEach`. Brake row: table `ai_brake` (id 1, `unavailable_until`).
- AI functions (P4): define each one with `defineAiFunction({ fn, quota, output, request, cacheParts? })` and run it with `runAiFunction(def, input, userId)` (`src/ai/functions.ts`: cache -> brake 503 -> quota -> validated call, one retry, 502 `AI_BAD_RESPONSE` -> cache; the unit is given back on failure). Cache store `aiCacheStore` and `cacheKey()` in `src/ai/cache.ts`; normalize text with `normalizeText()` before building cache parts.
- AI brake (P4): `geminiClient.executeWithFallback` throws `AiUnavailableError` (503) while `ai_brake` is ahead and activates it when every model answers `RESOURCE_EXHAUSTED`; AI routes add `...aiUnavailable` to their contract responses. Tests forcing model errors use `new GeminiClient()` (the shared one keeps 65 s cooldowns in memory).
- Job queue (P4): register a kind with `jobHandlers.register(kind, handler)` (`src/ai/jobs/registry.ts`, idempotent handler returning the job `result`) and enqueue with `jobWorker.enqueue(kind, payload, userId)` after the transaction commits (`src/ai/jobs/worker.ts`). DB access in `aiJobsStore` (`src/ai/jobs/store.ts`). Tests build `new JobWorker(registry, timers)` with manual timers and `clock.now` (see `tests/ai/jobs.test.ts`), then `await worker.idle()`. Boot work goes in `startAiBackgroundWork()` (`src/ai/background.ts`, called once from index.ts). `src/lib/client.ts` mocks must also export `outsideTransaction`.
- AI functions can add `check(output, input)` (content errors -> one retry, then 502 with the unit given back). Rework with AI: `overrideAiFunction` (`src/ai/override.ts`); private senses only via `lexemesService.addPrivateSenses`.
- Overrides (P4): patch type and `mergePatches`/`prunePatch` in `src/services/override-patch.ts`; the mapper takes the patch as an optional argument and `findOverrides(userId, ids)` (`lexeme-records.ts`) loads it, so every lexeme/item read must pass the asking user.
- Collection job (P5): handler `runCollectionJob` (`src/services/collection-job.ts`); throw `JobFailedError(code)` (`src/ai/jobs/registry.ts`) to fail a job for good; idempotency via `aiJobsStore.saveResult` in the same transaction. Fake answers in `tests/support/collection-ai.ts`.
- Sentences (P6): tables in `src/db/models/sentences.ts`; validate with `validateSentence(draft, { senseId, pos, lemma, forms })`, fill with `fillTemplate()` and compare answers with `sameAnswer()` (`src/ai/validate/sentence.ts`).
- Chat (P7): `chatAiFunctions.translate/explain` (`src/ai/chat.ts`), system prompts `CHAT_SYSTEM_INSTRUCTIONS[mode]` (`src/ai/prompts/chat.ts`) for `fakeGemini.callsWith()`.
- Sentences job (P6): `enqueueSentences(senseIds)` / `runSentencesJob` (`src/services/sentences-job.ts`, ceilings in `sentenceLimits`), DB access in `sentenceBank` (`src/services/sentence-bank.ts`). Adding senses to a collection now runs sentence jobs in the background: tests counting AI calls filter with `fakeGemini.callsWith(<system instruction>)`; fake sentence answers in `tests/support/sentence-ai.ts`. `afterCommit(cb)` (`src/lib/client.ts`) runs cb after the outermost commit; `jobWorker.enqueue` uses it, so enqueue inside transactions is safe. `src/lib/client.ts` mocks must also export `afterCommit`.
