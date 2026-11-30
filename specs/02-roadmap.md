# Hoja de ruta

Fases en orden de construcción. Cada una termina con una demo que Carlos puede ver; cuando su evaluación aprueba, el bucle la pasa a main.

## P0 Cimientos
- Objetivo: tests con PGlite en memoria y Gemini falso, typecheck, smoke check (`init.sh`) y escenario automático (`bun run escenario`) sobre los endpoints que ya existen.
- Specs: `pruebas.md`
- Demo: `bun test` y `bun run escenario` pasan en el servidor sin `.env` ni red, y cubren login, colecciones y palabras.

## P1 Seguridad y contrato
- Objetivo: ninguna escritura de colecciones funciona sobre una colección ajena, y `contract/openapi.json` describe todos los endpoints actuales con sus respuestas.
- Specs: `colecciones.md`, `contrato.md`
- Demo: `DELETE /collections/erase-word` sobre una colección ajena responde 404 sin borrar nada; `bun run contract --check` pasa y el contrato lista todas las rutas.

## P2 Comunidad
- Objetivo: listar y buscar colecciones de otros usuarios, enlazarlas a las tuyas y quitarlas, con el contrato actualizado.
- Specs: `comunidad.md`
- Demo: el escenario automático hace que un usuario encuentre la colección de otro, la enlace, la vea en `GET /collections` con `owner: false` y la quite.
