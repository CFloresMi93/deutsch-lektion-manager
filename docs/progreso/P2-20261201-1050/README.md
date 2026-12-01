# Evaluación de P2 (tercera) — 2026-12-01 10:50

Reevaluación tras T021 (JSON vacío o mal formado → 400, respuesta a N005) y T022 (línea rota de `drizzle/` en `.gitignore`, respuesta a N001).

## Qué se puede hacer ahora
- Todo lo de comunidad (buscar, enlazar, ver al día sin editar, quitar), como en la evaluación anterior.
- Un cuerpo JSON vacío o mal formado en cualquier ruta con cuerpo responde 400 con el mismo cuerpo que los demás errores de validación, ya no 500.
- Las migraciones de `drizzle/` están en git y el `.gitignore` ya no tiene la línea pegada.

## Verificación
- `bun run typecheck` → 0; `env -u DATABASE_URL bun test` → 186 OK, 0 fallos; `bun run contract --check` → al día; `./init.sh` → SMOKE OK; `bun run escenario` → `ESCENARIO OK`.
- Sondeo manual en memoria: cuerpo vacío, `{mal` y `content-type` con `charset` → 400 «Malformed JSON in request body»; sin `content-type` o `text/plain` → 400 de validación normal; `null` y `[]` → 400 de Zod; sin API key → 401 antes de leer el cuerpo; ruta inexistente → 404; GET sin cuerpo → 200.
- `.gitignore`: sin `drizzle`, `# Logs` en su línea (42), `git check-ignore drizzle/…` no lo ignora, las migraciones siguen versionadas.
- Revisión de código: el 400 se resuelve en un único punto (`app.onError`), solo para ese `HTTPException`; el resto sigue en `handleControllerError`. Contrato regenerado con la descripción del 400.

## Notas por criterio
- Funcionalidad: pasa — AC-COM-01..13, F047, F048 y F049 comprobados por tests, escenario y sondeo.
- Profundidad: pasa — el 400 cubre las 11 rutas con cuerpo JSON (test que recorre el contrato), no solo una.
- Experiencia: pasa — mismo formato que los demás 400 de validación, descrito en el contrato.
- Calidad del código: pasa — sin cambios de esquema ni migraciones, capas respetadas, tests significativos.

## Resultado: EVAL_PASS

## Qué necesito de ti
- P2 no tiene features `byCarlos`.
- N007 (abierto): si quieres un `code` en los 400 de validación.
- N008 (nuevo, menor): `authGuard` responde en español («No se proporcionó una API Key», «Formato de API Key inválido») aunque las specs dicen que los mensajes de la API están en inglés «como hoy». Lo dejo como está; dime si lo pasamos a inglés.
- Sin capturas: es una API REST sin nada visual (Playwright no conectó; se probó por HTTP en memoria).
