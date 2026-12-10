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

## P3 Modelo de sentidos y API v2
- Objetivo: borrar las tablas v1 de palabras y colecciones y crear el modelo de lexemas y sentidos con las clases cerradas sembradas; enriquecimiento nuevo con validación; diccionario y colecciones sobre sentidos; contrato v2 comprobado contra los ejemplos compartidos.
- Specs: `modelo-datos.md`, `enriquecimiento.md`, `diccionario-colecciones.md`, `api-v2.md` (y los criterios actualizados de `pruebas.md`, `contrato.md`, `colecciones.md` y `comunidad.md`)
- Demo: `bun run escenario` busca «verlassen» y obtiene sus dos sentidos (el segundo, *sich verlassen auf* + Akk), crea «Ir al médico», le añade sentidos y los lee con `GET /collections/items`; los tests validan todos los ejemplos de `specs/ejemplos-api/` de esta fase.

## P4 Control de IA y correcciones
- Objetivo: módulo `src/ai/` con cuotas por usuario, freno global, caché, cola de trabajos en PostgreSQL sin sondeo continuo y mantenimiento al arrancar; `/status` con el tamaño de la base de datos; correcciones por usuario a mano y con IA.
- Specs: `ia-control.md`, `correcciones.md`
- Demo: con el Gemini falso, un usuario corrige las traducciones de Arzt y solo él las ve; «Rehacer con IA» le crea un sentido privado; al agotar la cuota recibe 429 y, con el cupo de Gemini agotado, 503 hasta el reinicio.

## P5 Crear colección con IA
- Objetivo: `POST /ai/collections` con tema o texto y tamaño, ejecutado como trabajo en la cola con una sola llamada a la IA.
- Specs: `colecciones-ia.md`
- Demo: el escenario pide «ir al médico» (10 palabras), espera al trabajo y lee la colección creada con sus 10 sentidos.

## P6 Banco de frases y revisión con IA
- Objetivo: frases por sentido generadas en segundo plano al añadir sentidos, validadas y con techos de tamaño; `GET /sentences`; rotación sin crecer; limpieza; `POST /ai/review` con caché.
- Specs: `frases.md`
- Demo: tras añadir sentidos a una colección, `GET /sentences` devuelve 3 frases por sentido; una traducción alternativa revisada por la IA falsa pasa a aceptada.

## P7 Minichat
- Objetivo: `POST /ai/chat` para traducir con desglose y explicar, con límites, caché y cuota.
- Specs: `minichat.md`
- Demo: traducir «Mañana tengo que llamar al médico.» devuelve la traducción y su desglose; repetirla sale de caché sin gastar cuota.

## P8 Ampliar colección con IA
- Objetivo: `POST /ai/collections/:id/expand` con 10, 20 o 30 palabras y una pista opcional, como trabajo en la cola que conoce el título, la descripción y los lemas de la colección y añade solo sentidos nuevos; `AiJob` con `kind` y `addedCount`.
- Specs: `colecciones-ia-ampliar.md`, `api-v2.md`
- Demo: el escenario amplía en 10 palabras una colección creada con IA (Gemini falso) y la lee con sus sentidos nuevos.
