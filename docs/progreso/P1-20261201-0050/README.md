# Evaluación P1 · Seguridad y contrato (2026-12-01 00:50)

**Resultado: APRUEBA.** El fallo de la evaluación anterior (AC-CONTRATO-02) está corregido por T019.

## Lo que ya se puede hacer
- `DELETE /collections/erase-word` sobre una colección ajena responde 404 sin borrar nada; el autor la borra (200); si B borra la misma palabra de su propia colección, la de A no cambia.
- PATCH, DELETE y POST `/:id/words` sobre colección ajena: 404 y la colección sigue igual. Lectura ajena con `owner: false`.
- `GET /collections` trae `authorName`; al borrar una colección enlazada desaparece el enlace.
- `contract/openapi.json`: OpenAPI 3.1, las 22 rutas de la app (igual que `app.routes`), `x-api-key` en todas menos `/health`, `/status`, login, registro y pow. `/openapi.json` y `/contract` dan 404.
- `bun run contract --check` nombra las rutas afectadas también cuando cambia un esquema compartido.

## Verificación ejecutada
- `bun run typecheck` → 0 · `bun test` (sin DATABASE_URL) → 131 OK · `bun run contract --check` → 0 · `./init.sh` → SMOKE OK · `bun run escenario` → ESCENARIO OK.
- `--check` a mano (cambio deshecho después):
  - campo extra en `VerbPreposition` (anidado dos niveles) → sale con 1 y nombra `POST /words`, `GET /words/by-collections`, `GET /words/by-ids`, `GET /words/exact` y `POST /words/enrich`;
  - `uptimeSeconds` de entero a número en `Status` → sale con 1 y nombra `GET /status`.
- Script propio (borrado tras usarlo) sobre PGlite, validando cada respuesta contra el contrato: 15 comprobaciones OK, 0 fallos.
- No hay capturas: es una API sin interfaz, y el MCP de Playwright no conectó; todo se probó con peticiones en memoria.

## Notas por criterio
| Criterio | Nota | Motivo |
|---|---|---|
| Funcionalidad | pasa | Propiedad de colecciones, `authorName` y contrato funcionan de punta a punta. |
| Profundidad | pasa | `--check` nombra rutas con esquemas en línea y compartidos (también indirectos). |
| Experiencia | pasa | Respuestas homogéneas, contrato estable y legible, mensajes de `--check` claros. |
| Calidad de código | pasa | Capas respetadas, sin stubs, tests de API validados contra el contrato. |

## Qué necesito de ti
No hay criterios de P1 marcados para ti. Siguen abiertos en la revisión humana:
- N005: un JSON vacío o mal formado responde 500 en vez de 400. ¿Se corrige?
- N006: PATCH y DELETE usan códigos distintos para la colección ajena (erase-word usa el de DELETE). ¿Un único código?
- N001–N004 (de P0): `.gitignore` de `drizzle/`, transacciones anidadas en producción, búsqueda por subcadena y rutas sin 400.
