# Comunidad

## Propósito
Cada usuario puede descubrir las colecciones de los demás y enlazarlas a las suyas. Una colección enlazada no es una copia: el usuario ve siempre la versión actual del autor, no puede editarla y puede quitarla cuando quiera. La tabla de enlaces (`user_collections_saved`) y su borrado en cascada ya existen; faltan las rutas.

## Comportamiento
Todas las rutas piden `x-api-key` (van en el router de colecciones, que ya usa `authGuard`). Las rutas estáticas se registran antes de `/:id`, como ya indica el router.

**`GET /collections/community`**
- Query: `q` (opcional, texto, se recorta; vacío equivale a no enviarlo), `limit` (opcional, entero 1–50, por defecto 20), `offset` (opcional, entero ≥ 0, por defecto 0). Valores fuera de rango: 400.
- Devuelve las colecciones cuyo autor no es el usuario, incluidas las que ya tiene enlazadas. Con `q`, solo las que contienen `q` en el nombre o en la descripción, sin distinguir mayúsculas (`ILIKE`).
- Orden: `createdAt` descendente y, a igualdad, `id`.
- Respuesta 200: `{ message, data: { items, total } }`, donde `total` es el número de colecciones que cumplen el filtro (sin paginar) e `items` la página pedida. Cada elemento: `id`, `name`, `description` (puede ser `null`), `createdAt`, `authorName`, `wordCount` y `saved` (`true` si el usuario ya la tiene enlazada).

**`POST /collections/:id/save`**
- Enlaza la colección `:id` al usuario. Usa el servicio que ya existe (`addToMyFavourites`).
- 200 con la colección en la misma forma que un elemento de `GET /collections` (`owner: false`, `authorName`, `wordCount`…).
- Si ya estaba enlazada: 200 con la misma respuesta, sin duplicar la fila (idempotente).
- Si `:id` es del propio usuario: 400 con `code` `OWN_COLLECTION`.
- Si no existe: 404.

**`DELETE /collections/:id/save`**
- Quita el enlace. 200 si existía; 404 si no estaba enlazada o no existe. Nunca borra la colección ni sus palabras.

## Datos
- `authorName` es `users.name` del autor. `wordCount` es el número de sentidos de la colección (`collection_items` desde la v2).

## Interfaz
- Las tres rutas, descritas en el contrato (`specs/contrato.md`) en el mismo commit que las implementa.

## Criterios de aceptación
- AC-COM-01: con colecciones de A, B y C, `GET /collections/community` de A devuelve solo las de B y C, ordenadas de la más nueva a la más antigua (verify: test)
- AC-COM-02: cada elemento trae `id`, `name`, `description`, `createdAt`, `authorName`, `wordCount` y `saved` con los valores correctos (`wordCount` igual al número de palabras; `authorName` el nombre del autor) (verify: test)
- AC-COM-03: `q=okto` encuentra «Jerga del Oktoberfest» y no «En la Oficina»; `q` también busca en la descripción; `q` con solo espacios devuelve lo mismo que sin `q` (verify: test)
- AC-COM-04: con 25 colecciones ajenas, `limit=20` devuelve 20 y `total: 25`; `offset=20` devuelve las 5 restantes; `limit=0`, `limit=51` y `offset=-1` responden 400 (verify: test)
- AC-COM-05: tras `POST /collections/:id/save` de una colección de B, `GET /collections` de A la incluye con `owner: false` y `authorName` de B, y en `GET /collections/community` aparece con `saved: true` (verify: test)
- AC-COM-06: repetir `POST /collections/:id/save` responde 200 y `user_collections_saved` sigue teniendo una sola fila para ese par (verify: test)
- AC-COM-07: `POST /collections/:id/save` con una colección propia responde 400 con `code` `OWN_COLLECTION`; con un id inexistente, 404; con un id que no es UUID, 400 (verify: test)
- AC-COM-08: `DELETE /collections/:id/save` quita el enlace (deja de salir en `GET /collections` y vuelve `saved: false`) y la colección de B sigue intacta con sus palabras; repetirlo responde 404 (verify: test)
- AC-COM-09: cuando B añade una palabra a su colección, A la ve al leer la colección enlazada (`GET /collections/:id` y `GET /collections/items`), sin volver a enlazarla (verify: test)
- AC-COM-10: A no puede editar la colección enlazada: `PATCH`, `DELETE /collections/:id`, `POST /collections/:id/items` y `DELETE /collections/:id/items/:senseId` responden 404 (cubierto por `specs/colecciones.md`, comprobado aquí con una colección enlazada) (verify: test)
- AC-COM-11: sin `x-api-key`, las tres rutas responden 401 (verify: test)
- AC-COM-12: `GET /collections/community` no tapa a `GET /collections/:id`: pedir una colección por id sigue funcionando y `community` no se interpreta como id (verify: test)
- AC-COM-13: el escenario automático incluye el recorrido de la demo de P2 (buscar, enlazar, ver con `owner: false`, quitar) y lo imprime paso a paso (verify: eval)

## Fuera de alcance
- Copiar una colección para editarla.
- Valoraciones, seguidores, comentarios o colecciones destacadas.
- Avisar al usuario cuando el autor cambia o borra una colección enlazada.
