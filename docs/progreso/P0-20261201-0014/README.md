# Evaluación P0 — Base de pruebas (2026-12-01)

**Resultado: APROBADA.** Las 14 funcionalidades de P0 (F001–F014) se cumplen.

## Qué se puede hacer ahora
- `bun test`: 90 tests, 0 fallos, sin `.env` ni `DATABASE_URL`, todo sobre PGlite en memoria y con Gemini falso (`bun-test.txt`).
- `bun run typecheck`: 0 errores.
- `./init.sh`: imprime `/health` y `/status` en 200 sobre PGlite (`init-sh.txt`).
- `bun run escenario`: 8 pasos OK (sembrar, login de dos usuarios, crear colección, añadir palabras, leer por colecciones, aislamiento entre usuarios, borrar palabra) (`escenario.txt`).

## Qué he comprobado además
- Con `DATABASE_URL` apuntando a una IP real y `ENV=LOC` en el entorno, los tests siguen sin salir a la red: la preparación sobrescribe el entorno.
- La tabla de casos de rutas coincide exactamente con `app.routes`; cada ruta tiene un caso 2xx y uno 400 (salvo las 3 que no leen entrada, ver N004).
- `index.ts` sigue usando postgres-js: con una base inaccesible sale con 1 como antes.
- Cambios en código de producción: solo `pow.service.ts` (dificultad en la instancia, sigue siendo 5) y la búsqueda «contiene» de `/words/search` (N003).

## Notas
| Criterio | Nota | Motivo |
|---|---|---|
| Funcionalidad | pasa | Todos los comandos de la spec terminan con 0 |
| Profundidad | pasa | Cubre los 13 AC-PRUEBAS, con casos de error y de red bloqueada |
| Experiencia | pasa | Salidas legibles, una línea OK/FALLO por paso |
| Calidad de código | pasa | Producción intacta; tests con aserciones reales, sin stubs de lógica |

Sin capturas: es una API sin interfaz; las salidas de los comandos están en los `.txt` de esta carpeta.

## Qué necesito de ti
No hay criterios `byCarlos` en P0. Siguen abiertos N001–N004 en `plan.json` (revisión humana), ninguno bloquea.
