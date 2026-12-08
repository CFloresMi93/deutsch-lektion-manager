# Diccionario y colecciones v2

## Propósito
Las rutas que la app usa para buscar palabras y llenar colecciones, sobre el modelo de lexemas y sentidos (`specs/modelo-datos.md`) y con las formas de `specs/api-v2.md`.

## Comportamiento
- **Diccionario:** `POST /words/enrich` (`specs/enriquecimiento.md`), `GET /words/search` y `GET /lexemes/:id` según `specs/api-v2.md`.
  - `GET /words/search?q=`: busca `q` normalizado en `lemma_search` y en `translations_search` de los sentidos visibles para el usuario; primero coincidencias exactas de lema, después las que empiezan por `q`, después las parecidas (trigram); hasta 20 lexemas con todos sus sentidos visibles.
  - Sentidos visibles para un usuario: los globales y los privados suyos.
- **Colecciones:**
  - `GET /collections/:id`: la colección y sus `CollectionItem` (cualquier usuario autenticado puede leer cualquier colección, como en la v1).
  - `GET /collections/items?ids=`: los `CollectionItem` de varias colecciones en una llamada; cada uno con su `collectionId`, así la app cuenta por colección sin una llamada por colección.
  - `POST /collections/:id/items` y `DELETE /collections/:id/items/:senseId`: solo el autor (`specs/colecciones.md`). Un sentido privado puede añadirlo solo su dueño; una vez en la colección, lo ven todos los que la leen.
  - `wordCount` en `GET /collections` y en Comunidad = número de `collection_items`.
  - Al añadir sentidos se llama a un gancho `onSensesAdded(senseIds)` (vacío en esta fase; lo usa `specs/frases.md`).
- **Rutas retiradas** (lista de `specs/api-v2.md`): se quitan del router, del contrato y del código que solo ellas usaban; responden 404 «Route not found».
- **Contrato:** `src/contract/` y `contract/openapi.json` pasan a la v2 en esta fase (`specs/contrato.md`, AC-CONTRATO-08 a 10).
- **Escenario automático** (`bun run escenario`) reescrito para la v2: login, buscar «verlassen» (Gemini falso), ver sus dos sentidos, crear «Ir al médico», añadir el sentido «confiar en» y el sustantivo Arzt, leer con `GET /collections/:id` y `GET /collections/items`, quitar un sentido, comprobar que otro usuario lee la colección pero no puede escribir en ella, y el recorrido de Comunidad de P2.

## Datos
- Formas de `specs/api-v2.md`; ejemplos en `specs/ejemplos-api/` (`search-bank.json`, `collection-detail.json`, `collection-items.json`, `collection-add-items.json`, `collection-remove-item.json`, `error-unknown-sense.json`, `error-word-not-found.json`).

## Interfaz
- Rutas de la API.

## Criterios de aceptación
- AC-DICC-01: `GET /words/search?q=bank` devuelve los dos lexemas *Bank* (plurales Bänke y Banken) con la forma de `search-bank.json`; `q=medico` encuentra Arzt por su traducción «médico» (verify: test)
- AC-DICC-02: `GET /words/search?q=a` responde 400 (menos de 2 caracteres) y nunca llama a la IA (verify: test)
- AC-DICC-03: `GET /lexemes/:id` devuelve el lexema; un id inexistente responde 404 `NOT_FOUND`; un sentido privado de otro usuario no aparece en sus `senses` (verify: test)
- AC-DICC-04: `GET /collections/:id` devuelve `collection` y `items` en orden de `addedAt`, cada item con su `lexeme` sin `senses` y su `sense`, con las claves de `collection-detail.json` (verify: test)
- AC-DICC-05: `GET /collections/items?ids=A,B` devuelve los items de A y luego los de B, cada uno con su `collectionId`; ids inexistentes se ignoran; 0 o más de 50 ids responden 400 (verify: test)
- AC-DICC-06: `POST /collections/:id/items` con dos sentidos devuelve los dos items añadidos; repetirlo devuelve `items: []` y la colección no tiene duplicados; con un sentido inexistente responde 400 `UNKNOWN_SENSE` y no añade ninguno de la lista (verify: test)
- AC-DICC-07: el dueño de un sentido privado puede añadirlo a su colección; otro usuario recibe 400 `UNKNOWN_SENSE`; un tercero que lee la colección ve ese item (verify: test)
- AC-DICC-08: `DELETE /collections/:id/items/:senseId` devuelve `{ removed: true }` y el sentido desaparece; repetirlo responde 404 (verify: test)
- AC-DICC-09: `wordCount` en `GET /collections` y en `GET /collections/community` es el número de items de cada colección (verify: test)
- AC-DICC-10: las nueve rutas retiradas de `specs/api-v2.md` responden 404 y no están en el contrato (verify: test)
- AC-DICC-11: `bun run escenario` recorre el escenario v2 descrito arriba e imprime una línea `OK` por paso; termina con 0 (verify: eval)

## Fuera de alcance
- Paginación del diccionario.
- Orden manual de los items de una colección.
