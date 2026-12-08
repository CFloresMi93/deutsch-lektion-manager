# Contrato de la API

## Propósito
La app de Unity se construye en otro repo con su propio bucle y no puede leer este código. El contrato es un archivo OpenAPI generado desde el código que la app copia a sus specs. Si el contrato no coincide con el código, los tests fallan.

## Comportamiento
- `src/contract/` declara cada ruta de la app: método, ruta (con parámetros), si pide `x-api-key`, los esquemas de entrada (los validadores Zod que ya existen en `src/validators/`) y un esquema Zod por cada respuesta posible (código de estado y cuerpo).
- Las respuestas se describen con su envoltorio real: `{ message, data }` en éxito y `{ message, code }` (o `{ message }` donde hoy sea así) en error. Los esquemas de respuesta salen de lo que devuelven hoy los services, sin cambiar las respuestas para que encajen.
- `bun run contract` escribe `contract/openapi.json` (OpenAPI 3.1, JSON con sangría de 2 espacios y claves en orden estable, para que los diffs sean legibles). Usa `z.toJSONSchema` de Zod 4.
- `bun run contract --check` genera en memoria, compara con el archivo y sale con 1 (diciendo qué rutas difieren) si no coinciden.
- El servidor no expone el contrato: no hay ruta `/openapi.json` ni documentación por HTTP.
- Cada vez que una tarea cambia una ruta o una respuesta, actualiza `src/contract/` y regenera el archivo en el mismo commit.

## Datos
- `contract/openapi.json`: `info.title` «Deutsch Lektion Manager API», `info.version` igual a `version` de `package.json`, seguridad `x-api-key` (cabecera) en las rutas que la piden.

## Interfaz
- Comandos `bun run contract` y `bun run contract --check`.

## Criterios de aceptación
- AC-CONTRATO-01: `bun run contract --check` termina con 0 en el repo tal como queda tras cada tarea (verify: test)
- AC-CONTRATO-02: si se cambia un esquema de respuesta en `src/contract/` sin regenerar, `bun run contract --check` termina con 1 y nombra la ruta (verify: test)
- AC-CONTRATO-03: el conjunto de pares método y ruta del contrato es igual al de las rutas registradas en la app Hono (`app.routes`, incluidas `/health` y `/status`): un test falla si sobra o falta alguna (verify: test)
- AC-CONTRATO-04: en cada test de API, el cuerpo de la respuesta se valida contra el esquema del contrato para su ruta y código de estado; una respuesta que no encaja hace fallar el test (verify: test)
- AC-CONTRATO-05: las rutas protegidas por `authGuard` declaran la seguridad `x-api-key`, y `/users/login`, `/users/register` y `/users/pow/challenge` no la declaran (verify: test)
- AC-CONTRATO-06: el contrato es OpenAPI 3.1 válido según un validador escrito con los tipos de la especificación o comprobando la estructura mínima (`openapi`, `info`, `paths`, `components`) y que cada `$ref` resuelve (verify: test)
- AC-CONTRATO-07: `GET /openapi.json` y `GET /contract` responden 404 en la app (verify: test)
- AC-CONTRATO-08: el contrato describe las rutas y formas de `specs/api-v2.md` (tipos `Lexeme`, `Sense`, `CollectionItem`, `Sentence`, `AiQuota`, `AiJob` como componentes reutilizados) y no contiene ninguna ruta retirada (verify: test)
- AC-CONTRATO-09: cada archivo de `specs/ejemplos-api/` valida contra el esquema de su `route` y `status` en el contrato generado; un test recorre todos los ejemplos y falla nombrando el archivo y el campo que no encaja. Las rutas cuyo ejemplo existe pero aún no están construidas se saltan solo hasta su fase (el test lista cuáles salta) (verify: test)
- AC-CONTRATO-10: en los tests de API de las rutas v2, además de validar contra el contrato (AC-CONTRATO-04), la respuesta tiene exactamente las mismas claves que el ejemplo de su ruta en `specs/ejemplos-api/` (mismos nombres a todos los niveles; los valores pueden diferir) (verify: test)

## Fuera de alcance
- Generar clientes (C# o TypeScript) a partir del contrato.
- Publicar el contrato fuera del repo.
