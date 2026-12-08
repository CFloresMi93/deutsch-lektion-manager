# Enriquecimiento con IA v2

## Propósito
Cuando un usuario busca una palabra que no está en la base de datos, Gemini la describe (lexemas, gramática y sentidos) y se guarda para todos. El prompt de la v1 mezcla significados de usos distintos (sobre todo reflexivos y verbos con preposición), gasta muchos tokens en clases cerradas y prefijos, y a veces traduce mal. Esta versión lo rehace con el modelo de `specs/modelo-datos.md`.

## Comportamiento
- **Orden en `POST /words/enrich`:**
  1. Normaliza la entrada (recorta espacios; ignora mayúsculas para buscar).
  2. Si es una forma de clase cerrada de la tabla de `specs/modelo-datos.md` (dem, mich…) o el lema de un lexema sembrado, devuelve ese lexema sin IA (`source: "database"`).
  3. Si hay lexemas con ese `lemma_search` exacto (cualquier `pos`), los devuelve sin IA (`source: "database"`).
  4. Si no, llama a la IA (`source: "ai"`), valida, guarda y devuelve lo guardado. Si la IA no devuelve ninguna entrada válida: 404 `WORD_NOT_FOUND`.
- **Prompt nuevo** (en `src/ai/prompts/enrich.ts`, en inglés para ahorrar tokens, con los ejemplos en alemán y español):
  - Rol: lexicógrafo de alemán para hispanohablantes. La entrada puede ser alemana o española (evaluar las dos lecturas, como en la v1).
  - Solo clases abiertas: `noun`, `verb`, `adjective`, `adverb`, `expression` y `other` (interjecciones, numerales). Si la lectura lleva a un artículo, pronombre, preposición o conjunción, devuelve solo su lema y `pos`: el backend lo enlaza al lexema sembrado y no inserta nada. No genera prefijos sueltos.
  - Una entrada por lexema; sustantivos con plural distinto son lexemas distintos (*Bank*: Bänke / Banken).
  - **Sentidos:** cada uso con distinto significado es un sentido. Regla explícita: «si el uso reflexivo o con preposición cambia el significado, es otro sentido, con su `reflexive` y su `preposition` (palabra y caso fijo)». Hasta 4 sentidos por lexema, del más al menos frecuente, cada uno con 1–3 traducciones y una frase de ejemplo alemana con su traducción.
  - Ejemplos trampa dentro del prompt (entrada → salida resumida): *verlassen* (abandonar / sich verlassen auf + Akk: confiar en), *ärgern* (enfadar / sich ärgern über + Akk: enfadarse por), *erinnern* (recordar a alguien / sich erinnern an + Akk: acordarse de), *setzen* (poner / sich setzen: sentarse), *fahren* (ir, con `sein` / conducir, con `haben` como `auxiliary` del sentido), *Bank* (dos lexemas), *übersetzen* (inseparable: traducir / separable: cruzar en barca, dos lexemas), *bekommen* (recibir; nunca «convertirse»).
  - Salida estructurada con esquema Zod propio (`src/ai/schemas/enrich.ts`), con orden de propiedades fijado (como hoy `withPropertyOrdering`) y un campo `analysis` corto antes de las entradas.
- **Validación determinista antes de guardar** (`src/ai/validate/lexeme.ts`, reutilizada por correcciones y colecciones con IA):
  - Sustantivo: `gender` en `r/e/s` salvo solo plural; `plural` y `genitiveSingular` sin artículo; lema con mayúscula inicial.
  - Verbo: todas las formas no vacías y sin pronombre; si hay `separablePrefix`, el infinitivo empieza por él, `present3sg`, `present2sg` y `preterite3sg` acaban en « <prefijo>» y el participio empieza por él; si el infinitivo empieza por un prefijo inseparable (be, emp, ent, er, ge, miss, ver, zer), el participio no lleva «ge» delante del prefijo; `auxiliary` en `haben/sein`.
  - Adjetivo: comparativo y superlativo ambos nulos o ambos rellenos.
  - Sentidos: 1–3 traducciones, minúsculas, sin «o», «/», «,» ni paréntesis; `preposition` con una preposición sembrada y un caso `accusative/dative/genitive`; no hay dos sentidos con el mismo `reflexive`, la misma preposición y alguna traducción en común (se fusionan).
  - Una entrada que no pasa se reintenta una vez pidiendo a la IA solo esa entrada con el error; si vuelve a fallar, se descarta (las demás se guardan).
- **Guardado sin duplicar:** si un lexema ya existe (`lemma`, `pos`, `signature`), se reutiliza; sus sentidos nuevos (distinto `reflexive`/preposición, o mismas pero sin traducciones en común) se añaden al final, globales. Todo en una transacción.
- **Modelos:** lista de modelos gratuitos por función en `src/ai/models.ts` (la lista actual del backend, sin añadir modelos de pago). Enriquecimiento, correcciones y colecciones con IA: primero los Flash (`gemini-2.5-flash`, `gemini-3.5-flash`, `gemini-3.6-flash`, `gemini-3-flash-preview`), después los flash-lite. Chat y revisión: primero los flash-lite. Se mantiene el comportamiento de `executeWithFallback` (modelos caídos, espera por límite).

## Datos
- `evals/enrich.json`: casos trampa (al menos los 8 del prompt más 6 normales: Haus, schön, gehen, aufstehen, Mädchen, schnell) con lo esperado por caso: lexemas (`lemma`, `pos`, `signature`) y, por sentido, `reflexive`, preposición y caso, y una traducción que debe aparecer.
- En los tests, el Gemini falso devuelve para cada caso la salida «correcta» y para algunos una salida rota (sentidos mezclados, participio sin prefijo, traducción con «/»), para probar validación y reintento.

## Interfaz
- `POST /words/enrich` según `specs/api-v2.md`.

## Criterios de aceptación
- AC-ENRIQ-01: `POST /words/enrich` con «dem», «mich» o «mit» devuelve el lexema sembrado (der, ich, mit) con `source: "database"` y el Gemini falso no registra llamadas (verify: test)
- AC-ENRIQ-02: con «verlassen» y el Gemini falso devolviendo la salida de `evals/enrich.json`, la respuesta encaja con `specs/ejemplos-api/enrich-verlassen.json` (mismas claves; dos sentidos, el segundo con `reflexive: "accusative"` y `preposition` «auf» + `accusative`) y una segunda petición devuelve lo mismo con `source: "database"` sin llamar a la IA (verify: test)
- AC-ENRIQ-03: si la IA devuelve un verbo separable con un participio que no empieza por el prefijo, esa entrada se reintenta una vez; si vuelve mal se descarta y las demás entradas de la misma respuesta se guardan (verify: test)
- AC-ENRIQ-04: si la IA devuelve «con» → preposición «mit», el backend enlaza el lexema sembrado y no crea uno nuevo (el número de lexemas no cambia) (verify: test)
- AC-ENRIQ-05: si la IA devuelve un lexema que ya existe con un sentido nuevo (otro `reflexive` o preposición), el sentido se añade al final del existente y los sentidos anteriores conservan su `id` (verify: test)
- AC-ENRIQ-06: dos sentidos con el mismo uso y alguna traducción común se fusionan en uno al validar (verify: test)
- AC-ENRIQ-07: si todos los modelos fallan o la IA devuelve `entries: []`, responde 404 `WORD_NOT_FOUND` y no guarda nada (verify: test)
- AC-ENRIQ-08: el prompt de enriquecimiento contiene los 8 ejemplos trampa y no menciona prefijos sueltos ni artículos o pronombres como salida; un test lo comprueba sobre el texto del prompt (verify: test)
- AC-ENRIQ-09: la lista de modelos por función está en un solo archivo, el enriquecimiento prueba primero un modelo Flash y el chat un flash-lite, y todos los modelos son de la lista gratuita actual (verify: test)
- AC-ENRIQ-10: para cada caso de `evals/enrich.json`, pasar la salida «correcta» del Gemini falso por validación y guardado produce exactamente los lexemas y sentidos esperados del caso (verify: test)

## Fuera de alcance
- Medir el prompt contra Gemini real (requiere la clave de Carlos).
- Modelos de pago.
