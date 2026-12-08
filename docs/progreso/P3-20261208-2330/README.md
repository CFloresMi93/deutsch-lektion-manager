# Evaluación de P3: modelo de sentidos y API v2 (2026-12-08)

**Resultado: aprobada.** Sin capturas: es una API sin interfaz (01-architecture.md: el evaluador usa `app.request()` sobre PGlite, sin Playwright).

## Qué se puede hacer ya
- Buscar en el diccionario por lema o traducción (`bank` da las dos Bank; `medico`, Arzt; `tren`, Bahn y Zug; `bahn`, Bahn, Bahnhof y Autobahn) y leer un lexema por id.
- Enriquecer palabras: dem, Dem, mich, mit, Ihre e ihre salen de la base sin IA; «  verlassen  » y «VERLASSEN» se encuentran ya guardados; una palabra nueva hace una sola llamada a la IA y, si no hay entradas, da 404 `WORD_NOT_FOUND`.
- Colecciones por sentidos: añadir (sin duplicados, `UNKNOWN_SENSE` si alguno no existe y entonces no añade ninguno), leer con `/:id` y `/items` (otro usuario también puede leerlas), quitar (`{ removed: true }`; si se repite, 404) y `wordCount` correcto en tus colecciones y en Comunidad.
- Las nueve rutas retiradas responden 404 «Route not found».

## Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 372 OK, 12 saltados, 0 fallos; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → 19 OK, ESCENARIO OK.
- Peticiones propias: límites de validación (q de 1 y de 61 caracteres, word de 61, context de 201, 0/101 sentidos, 0/51 ids, ids no UUID → 400), un usuario sin clave (401), escritura de otro usuario (404 sin cambios) y lexema inexistente (404 `NOT_FOUND`).
- Regresiones de P0 a P2: login, Comunidad con búsqueda, enlazar (también la propia → 400 `OWN_COLLECTION`), PATCH ajeno → 404, JSON mal formado → 400, `/health` y borrado de una colección enlazada (desaparece para quien la enlazó). Todo bien.

## Notas
| Criterio | Nota | Motivo |
|---|---|---|
| Funcionalidad | Pasa | Todas las rutas de P3 funcionan de principio a fin, en los tests, en el escenario y en mis peticiones. |
| Profundidad | Pasa | Orden del enriquecimiento, validación con un reintento, fusión de sentidos, visibilidad de los sentidos privados y búsqueda por rangos, como en las specs. El 503 y la cuota llegan en P4. |
| Experiencia | Pasa | Las respuestas siguen el envoltorio y tienen las claves de los ejemplos compartidos; los errores son coherentes. |
| Calidad de código | Pasa | Capas respetadas (sin SQL en los controladores), `@google/genai` solo en `src/ai/`, un único mapeador, una única normalización y las reglas de validación como datos. Los tests son de verdad. |

F062 (AC-CONTRATO-08) sigue en `false` a propósito: se cierra cuando estén todas las rutas v2 (N011, T052).

## Qué necesito de ti
- **[N012]** Código del 404 al escribir en una colección ajena: `api-v2.md` dice `NOT_FOUND`; hoy POST items responde `COLLECTION_NOT_FOUND` y DELETE item responde `COLLECTION_NOT_REMOVE` («Collection cannot be removed»), según tu respuesta a N006. ¿Las pasamos a `NOT_FOUND`?
- **[N013]** «sein» como verbo no puede entrar nunca por `POST /words/enrich`: el lema coincide con el posesivo sembrado y se devuelve ese sin preguntar a la IA. ¿Lo dejamos así o preguntamos a la IA por las clases abiertas cuando solo hay clases cerradas sembradas?
- Observación (no es un fallo según la spec): buscar un plural («Bänke») no encuentra «Bank», porque solo se busca en lemas y traducciones.
