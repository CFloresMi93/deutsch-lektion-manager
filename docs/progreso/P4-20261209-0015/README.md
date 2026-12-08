# Evaluación de P4 — Control de IA y correcciones (2026-12-09)

**Resultado: APROBADA.**

## Qué se puede hacer ya
- Corregir a mano una palabra solo para ti (`PUT /lexemes/:id/override`): traducciones, nota, plural y demás gramática. Los demás usuarios siguen viendo la versión global, también en tus colecciones compartidas.
- «Rehacer con IA» (`POST /lexemes/:id/override/ai`): las diferencias van a tu corrección y los significados nuevos se crean como sentidos privados (`private: true`), que nadie más ve ni puede añadir a sus colecciones.
- Quitar la corrección (`DELETE`): vuelve la versión global; los sentidos privados que estén en una colección se conservan.
- Cuotas diarias por usuario (`GET /ai/quota`), freno global cuando Gemini agota el cupo (503 hasta la medianoche del Pacífico, guardado en la base de datos), caché global, cola de trabajos en PostgreSQL sin sondeo, mantenimiento al arrancar y tamaño de la base de datos en `GET /status`.

## Verificación
- `bun run typecheck` → 0 errores; `bun test` → 465 OK, 9 saltados (rutas de fases futuras), 0 fallos.
- `bun run contract --check` al día; `seed:closed-classes --check` al día; `./init.sh` → SMOKE OK; `bun run escenario` → ESCENARIO OK (regresión de P0–P3).
- Uso real por HTTP con el Gemini falso (`pruebas-http.ts.txt`, salida en `pruebas-http.txt`): 40 peticiones probando el caso feliz y los bordes (traducción con «/», plural con artículo, `lemma`/`pos`/`reflexive`/preposición en el cuerpo, gramática de otra categoría, sentido de otro lexema o privado de otro usuario, comentario de más de 200 caracteres, sin API key, uuid inválido, IA sin respuesta válida → 502 sin gastar cuota, cupo agotado → 503 y 0 llamadas mientras dura, vuelta tras el reinicio).
- No hay capturas: es una API y el navegador (Playwright) no conectó; las pruebas se hicieron por HTTP.

## Notas
| Criterio | Nota | Motivo |
|---|---|---|
| Funcionalidad | Pasa | Los 18 criterios de P4 (AC-IA-01…11, AC-CORR-01…07) tienen test y los de rutas se comprobaron a mano. |
| Profundidad | Pasa | Cola con reintentos 30 s/2 min/10 min, bloqueo vencido, aplazamiento por freno sin gastar intento; corrección acumulativa y podada a lo que difiere de la versión global. |
| Experiencia | Pasa | Errores `{ message, code }` claros (motivo de la validación en `message`); validaciones de entrada como la v1, según `api-v2.md`. |
| Calidad de código | Pasa | Todo Gemini dentro de `src/ai/` (test de frontera); funciones de IA como datos (`defineAiFunction`), registro `kind → handler`, un solo mapeador con el patch; sin dependencias nuevas. |

AC-IA-01 se prueba a nivel de módulo (`aiQuota.reserve`); la ruta `POST /ai/chat` llega en P5 (T051).

## Qué necesito de ti
Nada en esta fase: no tiene criterios `verify: carlos`.

## Observaciones menores (no bloquean)
- Si la IA responde bien pero falla el guardado posterior del sentido privado (error 500/422), la unidad de `rework` ya está gastada; hoy no hay forma conocida de provocarlo porque la respuesta se valida antes.
- Tras `DELETE`, un sentido privado conservado por estar en una colección sigue apareciendo en tu diccionario con `overridden: false`.
