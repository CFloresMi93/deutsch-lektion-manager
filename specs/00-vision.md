# Visión: Deutsch Lektion Manager (backend)

## Qué es
La API de la app de vocabulario alemán de Carlos (`CFloresMi93/deutsch-lektion-manager-unity`). Gestiona usuarios, palabras con sus datos gramaticales, colecciones de palabras y la búsqueda con IA (Gemini). Ya está construida y en uso. Esta versión la deja lista para la app completa: comunidad de colecciones, un contrato de la API que la app pueda leer y tests que no necesiten la base de datos real.

## Para quién
- La app de Unity, que es su único cliente.
- Carlos, que la mantiene y la despliega.

## Referencias
- El propio código actual (Hono, Drizzle, `postgres-js`, Zod): se mantiene su estructura de routers, controllers y services, y su forma de respuesta `{ message, data }` / `{ message, code }`.
- OpenAPI 3.1: formato del contrato que lee la app.

## Pilares
- No romper lo que ya usa la app: los endpoints actuales siguen respondiendo igual, salvo la corrección de seguridad de `specs/colecciones.md`.
- El contrato es la verdad compartida con la app y nunca se queda desactualizado.
- Los tests no tocan la base de datos de Carlos, ni la red, ni Gemini.
- Nada público de más: el contrato es un archivo del repo; el servidor no lo sirve.

## Alcance de la primera versión
- Base de tests con PGlite en memoria y un Gemini falso (`specs/pruebas.md`).
- Contrato OpenAPI generado desde el código y comprobado por tests (`specs/contrato.md`).
- Comprobación de propiedad en todas las escrituras de colecciones, incluida `erase-word` (`specs/colecciones.md`).
- Comunidad: listar y buscar las colecciones de otros usuarios, enlazarlas a las tuyas y quitarlas (`specs/comunidad.md`).
- Idioma de los textos del producto: los mensajes de la API siguen en inglés, como hoy.

## Fuera de alcance
- Cambios en el esquema de la base de datos o migraciones nuevas: todo lo de esta versión cabe en las tablas actuales (`user_collections_saved` ya existe).
- Recuperar contraseña, rachas, progreso o estadísticas de juego: los juegos viven solo en la app.
- Colecciones privadas: todas las colecciones son públicas.
- Servir el contrato o una documentación de la API por HTTP.
- Despliegue, Docker y la base de datos de desarrollo o producción de Carlos.
