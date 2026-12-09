# Evaluación P6 — Banco de frases y revisión con IA (2026-12-09 02:38)

**Resultado: APROBADA.** Las 11 funcionalidades de P6 (F123–F133) se comprueban y pasan; ninguna vuelve a `false`.

## Qué se puede hacer ya
- Al añadir sentidos a una colección se encolan trabajos de frases (10 sentidos por llamada) y, con el Gemini falso, cada sentido queda con 3 frases validadas.
- `GET /sentences?collectionIds=` devuelve las frases sin repetir (aunque se repita la colección en la consulta), suma 1 a `served_count`, lista `preparing` y no llama a la IA.
- `POST /ai/review`: respuesta igual a una aceptada → correcta sin IA ni cuota; respuesta nueva buena → se añade a `accepted` y gasta 1 de `rework`; 404 / 429 / 503 como dice la especificación.
- El mantenimiento borra las frases de los sentidos que ya no están en ninguna colección.

## Verificación ejecutada
- `bun run typecheck` → 0 errores.
- `env -u DATABASE_URL bun test` → 569 OK, 3 saltados, 0 fallos (52 archivos).
- `bun run contract --check` → al día; `bun run seed:closed-classes --check` → al día.
- `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK (los 3 pasos de frases incluidos).
- Sondeo HTTP propio (`sondeo-http.ts.txt`, salida en `sondeo-http-salida.txt`) sobre la app en memoria: 26 sentidos de todas las clases → 3 llamadas (10 + 10 + 6) y 78 frases, `preparing` vacío; segunda lectura con la colección repetida → mismas 78, `served_count` = 2 en todas, sin llamadas nuevas; review igual a la aceptada (mayúsculas, espacios, sin punto) → `correct: true` sin IA; respuesta en blanco → 400; respuesta nueva → `added: true`, `rework` 1/50; la misma de otro usuario → coincide ya con una aceptada, sin IA; frase inexistente → 404; quitar Bus de la colección + mantenimiento → 3 frases borradas (`orphanSentences: 3`), el resto se conserva; borrar la colección + mantenimiento → 0 frases.

Sin capturas: es una API REST sin interfaz (el MCP de Playwright tampoco conectó en esta sesión); la evidencia es la salida del sondeo.

## Notas
- Regresiones P0–P5: la suite completa, el smoke y el escenario (que recorre registro, login, diccionario, colecciones, comunidad, enriquecimiento y colecciones con IA) pasan sin fallos.
- Observación menor (no falla la especificación): la validación determinista no exige el hueco `P` en un verbo con preposición ni el `R` en uno reflexivo; la especificación solo lo pide en el prompt, no en la lista de validación.

## Notas por criterio
| Criterio | Nota | Motivo |
|---|---|---|
| Funcionalidad | Aprobado | AC-FRASES-01…11 pasan en tests, escenario y sondeo HTTP. |
| Profundidad | Aprobado | Techos (6 por sentido, total, 70 % de la BD), rotación sin crecer, reencolado y caché de review implementados como dice la especificación. |
| Experiencia | Aprobado | Respuestas con la forma de `sentences.json` y `ai-review.json`; mensajes y códigos coherentes con el resto de la API. |
| Calidad de código | Aprobado | Capas router/controlador/servicio; acceso a BD en `sentenceBank`; reglas de validación como datos; función de IA por `defineAiFunction`; sin lógica copiada; tests con significado. |

## Qué necesito de ti
Nada en esta fase.
