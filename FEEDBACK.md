# Feedback
<!-- Carlos: escribe aqui lo que quieras cambiar, una linea por cosa. El bucle lo convierte en tareas. -->
- [N001] Las migraciones de `drizzle/` deben estar en git (`index.ts` las aplica al arrancar). Quitar del `.gitignore` la entrada rota `drizzle/` y dejar el comentario `# Logs` en su propia línea. Ya he corregido la nota de `specs/01-architecture.md`.
- [N003] Dejarlo así: contiene el texto, con las que empiezan por él primero.
- [N004] Correcto como está: las rutas sin entrada que validar solo tienen su caso 2xx.
- [N005] Sí: un cuerpo JSON vacío o mal formado debe responder 400 con el mismo formato y `code` que los demás errores de validación, no 500. Actualizar el contrato y los tests.
- [N006] Dejarlo como está: cada ruta conserva su código actual.
