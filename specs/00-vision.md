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

## Versión 2 (desde P3): modelo de sentidos e IA
Carlos decidió el 08/12/2026 rehacer el modelo de datos y aprovechar la IA para una experiencia más personalizada, siempre con las colecciones del usuario como centro de la app (sin niveles A1, B1…):
- **Modelo de lexemas y sentidos** (`specs/modelo-datos.md`): se **borran** las palabras y colecciones de la v1 (decisión de Carlos; los usuarios se conservan). Las colecciones enlazan sentidos, no palabras.
- **Enriquecimiento nuevo** (`specs/enriquecimiento.md`) que separa los usos reflexivos y con preposición y deja las clases cerradas sembradas.
- **API v2** compartida con la app (`specs/api-v2.md` y `specs/ejemplos-api/`, idénticos en los dos repos) y rutas de diccionario y colecciones (`specs/diccionario-colecciones.md`).
- **Control de IA** (`specs/ia-control.md`): cuotas por usuario (generosas: hoy hay 2 usuarios), freno global cuando se agota el cupo gratuito de Gemini, caché, cola de trabajos en PostgreSQL preparada para que Render duerma el servicio, mantenimiento sin cron.
- **Correcciones por usuario** (`specs/correcciones.md`), **crear colección con IA** (`specs/colecciones-ia.md`), **banco de frases y revisión** (`specs/frases.md`) y **minichat** (`specs/minichat.md`).
- Coste cero: solo modelos gratuitos de Gemini (la lista actual). Base de datos en Neon gratuito (1 GB): nada crece sin techo. Backend en Render gratuito: sin pings programados.
- Carlos no revisa datos ni ejecuta nada a mano: todo se comprueba con tests, validación automática y el evaluador.

## Fuera de alcance
- (v1) Cambios en el esquema: aplicaba solo hasta P2; desde P3 el esquema cambia según `specs/modelo-datos.md`.
- Migrar los datos de palabras y colecciones de la v1.
- Niveles (A1, B1…), progreso de usuarios o estadísticas.
- Recuperar contraseña, rachas, progreso o estadísticas de juego: los juegos viven solo en la app.
- Colecciones privadas: todas las colecciones son públicas.
- Servir el contrato o una documentación de la API por HTTP.
- Despliegue, Docker y la base de datos de desarrollo o producción de Carlos.
