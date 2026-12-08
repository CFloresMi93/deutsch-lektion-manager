# Colecciones: propiedad y lectura

## Propósito
Todas las colecciones son públicas: cualquiera puede leerlas, pero solo su autor puede cambiarlas. Hoy `DELETE /collections/erase-word` no comprueba al autor y cualquier usuario puede quitar palabras de una colección ajena llamando a la API. Esta spec cierra ese hueco y fija con tests la regla en todas las escrituras. Desde la v2 (`specs/api-v2.md`) las rutas de contenido son las de `items`; la regla es la misma.

## Comportamiento
- Lectura, para cualquier usuario autenticado: `GET /collections/:id` y `GET /collections/items` funcionan con colecciones ajenas. `owner` es `true` solo para el autor.
- Escritura, solo el autor: `PATCH /collections/:id`, `DELETE /collections/:id`, `POST /collections/:id/items` y `DELETE /collections/:id/items/:senseId`. Sobre una colección ajena, o que no existe, responden 404 con el mismo `code` y mensaje que hoy usan `PATCH` y `DELETE` en ese caso, y no cambian nada.
- `DELETE /collections/:id/items/:senseId` comprueba el autor antes de borrar. Si el sentido no está en la colección (siendo el autor), responde 404 sin cambiar nada.
- Al borrar una colección, sus enlaces de comunidad (`user_collections_saved`) desaparecen por la cascada que ya existe: deja de salir en `GET /collections` de quien la tenía enlazada.
- `GET /collections` añade a cada colección `authorName` (el `name` del autor), además de lo que ya devuelve (`wordCount`, `owner`, etc.). Es un campo nuevo; los demás no cambian.

## Datos
- Sin cambios de esquema.

## Interfaz
- Las rutas y cuerpos actuales no cambian, salvo el campo nuevo `authorName` en `GET /collections`.

## Criterios de aceptación
- AC-COL-01: el usuario B llama a `DELETE /collections/:id/items/:senseId` con una colección de A y un sentido que contiene: responde 404 y el sentido sigue en la colección (verify: test)
- AC-COL-02: el autor A llama a `DELETE /collections/:id/items/:senseId` con su colección y un sentido que contiene: responde 200 y el sentido ya no está; los demás siguen (verify: test)
- AC-COL-03: el autor A llama a `DELETE /collections/:id/items/:senseId` con un sentido que no está en su colección: responde 404 (verify: test)
- AC-COL-04: el usuario B recibe 404 y la colección de A no cambia con `PATCH /collections/:id`, `DELETE /collections/:id` y `POST /collections/:id/items` (un test por ruta) (verify: test)
- AC-COL-05: el usuario B puede leer la colección de A con `GET /collections/:id` (con `owner: false`) y sus sentidos con `GET /collections/items?ids=<id>` (verify: test)
- AC-COL-06: `GET /collections` devuelve `authorName` en cada colección: el nombre del propio usuario en las suyas y el del autor en las enlazadas (verify: test)
- AC-COL-07: si A borra una colección que B tenía enlazada, deja de aparecer en `GET /collections` de B y la fila de `user_collections_saved` ya no existe (verify: test)
- AC-COL-08: el resto de campos de `GET /collections` no cambia: un test compara las claves de cada elemento con las de antes del cambio más `authorName` (verify: test)

## Fuera de alcance
- Colecciones privadas o compartidas con permisos de edición.
- `GET /collections/search`: se retira en la v2 (`specs/api-v2.md`).
