# Base de pruebas

## Propósito
Que el bucle pueda comprobar cada cambio sin la base de datos de Carlos, sin `.env`, sin red y sin gastar Gemini, y sin cambiar cómo arranca el servidor en producción.

## Comportamiento
- `bun test` carga una preparación común (por ejemplo `tests/preload.ts` desde `bunfig.toml`) que:
  - pone variables de entorno falsas antes de importar nada que lea `src/validators/env.ts`;
  - hace que `db` y `runInTransaction` de `src/lib/client.ts` usen PGlite en memoria en lugar de `postgres-js`, sin abrir ninguna conexión de red;
  - aplica las migraciones de `drizzle/` sobre PGlite (con `pg_trgm` y, si falta, la función `uuidv7()` de los tests: `specs/01-architecture.md`);
  - sustituye el cliente de Gemini por uno falso que devuelve respuestas fijas y registra las llamadas.
- Cómo se intercambian `db` y Gemini lo decide el bucle (un punto de inyección, un módulo de cliente seleccionable o `mock.module` de Bun), con dos condiciones: en producción el comportamiento es idéntico al actual, y ningún test puede llegar a la base de datos real aunque exista un `.env`.
- Utilidades de test: crear un usuario con su API key sin pasar por la prueba de trabajo, sembrar palabras de cada tipo (sustantivo con género y plural, verbo con formas y preposiciones, adjetivo, preposición con caso, conjunción, adverbio) y crear colecciones con palabras.
- La prueba de trabajo de `/users/register` se prueba aparte con una dificultad baja inyectada en el test; la dificultad real (`DIFFICULTY = 5`) no cambia.

## Datos
- Semillas en `tests/fixtures/` (TypeScript o JSON), con palabras alemanas reales y sus significados en español (desde la v2, como lexemas con sentidos: `specs/modelo-datos.md`); al menos: 6 sustantivos de los tres géneros (uno sin plural), 4 verbos (uno irregular, uno separable, uno con preposición fija, uno con `sein`), 3 preposiciones (acusativo, dativo y cambio de caso), 2 adjetivos, 1 conjunción y 1 adverbio.

## Interfaz
- `bun test`, `bun run typecheck`, `bun run escenario` e `init.sh`, como en `specs/01-architecture.md`.

## Criterios de aceptación
- AC-PRUEBAS-01: con `DATABASE_URL` sin definir y sin `.env` en la carpeta, `bun test` termina con 0 (verify: test)
- AC-PRUEBAS-02: durante `bun test` no se abre ninguna conexión TCP a PostgreSQL ni ninguna petición a Gemini: un test lo comprueba haciendo fallar cualquier intento (por ejemplo, `DATABASE_URL` apuntando a un puerto cerrado y el cliente falso de Gemini contando llamadas reales en cero) (verify: test)
- AC-PRUEBAS-03: las migraciones de `drizzle/` se aplican completas sobre PGlite y existen las tablas del modelo vigente (desde la v2, las de `specs/modelo-datos.md`) (verify: test)
- AC-PRUEBAS-04: una fila insertada en `lexemes` (en la v1, `words`) sin `id` recibe un UUID válido por defecto (verify: test)
- AC-PRUEBAS-05: `GET /words/search?q=bahn` sobre las semillas devuelve los lexemas cuyo lema contiene «bahn» (la búsqueda con `pg_trgm` funciona en PGlite) (verify: test)
- AC-PRUEBAS-06: `POST /users/login` con un usuario sembrado devuelve una API key que `authGuard` acepta en `GET /collections`; sin cabecera `x-api-key` responde 401 (verify: test)
- AC-PRUEBAS-07: `POST /users/register` con una solución válida de la prueba de trabajo (dificultad baja inyectada en el test) crea el usuario; con una solución inválida responde error y no lo crea (verify: test)
- AC-PRUEBAS-08: `POST /words/enrich` con una palabra que no está en la base de datos responde con los datos del Gemini falso, y el falso registra una llamada por petición (verify: test)
- AC-PRUEBAS-09: hay al menos un test de API por cada ruta que existe hoy en `src/app.ts` (estado 2xx con datos válidos y un error de validación 400) (verify: test)
- AC-PRUEBAS-10: `index.ts` y `src/lib/client.ts` siguen usando `postgres-js` con `DATABASE_URL` cuando no se ejecutan tests: arrancar con un `DATABASE_URL` inválido falla igual que hoy (verify: test)
- AC-PRUEBAS-11: `bun run typecheck` termina con 0 (verify: test)
- AC-PRUEBAS-12: `init.sh` termina con 0 e imprime el resultado de `/health` y `/status` sobre PGlite (verify: eval)
- AC-PRUEBAS-13: `bun run escenario` termina con 0 e imprime una línea `OK` por paso (login, crear colección, añadir palabras, leer palabras por colecciones, borrar una palabra) (verify: eval)

## Fuera de alcance
- Tests de rendimiento o de carga.
- Tests contra un PostgreSQL real.
