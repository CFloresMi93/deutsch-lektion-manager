# Modelo de datos v2: lexemas y sentidos

## Propósito
El modelo v1 (`words` con `unique(word, type)` y `meanings` como lista plana) no puede separar significados con distinto uso (*verlassen* «abandonar» y *sich verlassen auf* «confiar en»), ni homógrafos de la misma categoría (*die Bank*, plural *Bänke* o *Banken*), y le faltan formas que necesitan los juegos. Esta versión lo sustituye: **lexema** (lo que se conjuga o declina igual) → **sentidos** (significado y uso) → las colecciones enlazan **sentidos**.

## Comportamiento
- **Borrado decidido por Carlos:** una migración nueva elimina las tablas de palabras y colecciones de la v1 (`words`, `meanings`, `nouns`, `verbs`, `verb_prepositions`, `adjectives`, `prepositions`, `conjunctions`, `collections`, `collection_words`, `user_collections_saved`) y sus enums que ya no se usen, y crea las de la v2. **`users` y `api_keys` no se tocan**: los usuarios y sus sesiones siguen. No se migran datos.
- La migración se genera con drizzle-kit a partir del esquema de `src/db/models/` y se aplica sola al arrancar (`index.ts`, como hoy). Debe aplicarse igual sobre una base vacía (tests, PGlite) y sobre una base con las tablas v1 (producción).
- Tablas v2 (nombres de columna en `snake_case`; en la API, `camelCase` según `specs/api-v2.md`):

| Tabla | Columnas | Reglas |
|---|---|---|
| `lexemes` | `id` uuid (uuidv7), `lemma`, `lemma_search` (normalizado: minúsculas, ä→ae, ö→oe, ü→ue, ß→ss), `pos` (enum `pos`), `signature`, `seeded` bool, `created_at` | Único `(lemma, pos, signature)`. Índice trigram en `lemma_search`. `signature`: sustantivo = `<gender>|<plural>`; verbo = prefijo separable o vacío; pronombre = subtipo (`personal`, `reflexive`, `possessive`: *ihr* personal y *ihr* posesivo son dos lexemas); resto = vacío |
| `noun_forms` | `lexeme_id` (PK, FK cascade), `gender` (nullable), `plural` (nullable), `genitive_singular` (nullable), `number` (`both`/`singular`/`plural`), `n_declension` bool | `gender` null solo si `number = plural`; `plural` null solo si `number = singular` |
| `verb_forms` | `lexeme_id` (PK), `present_2sg`, `present_3sg`, `preterite_3sg`, `participle`, `auxiliary` (`haben`/`sein`), `separable_prefix` (nullable), `verb_class` | Todas las formas no vacías |
| `adjective_forms` | `lexeme_id` (PK), `comparative` (nullable), `superlative` (nullable), `declinable` bool | |
| `preposition_info` | `lexeme_id` (PK), `governed_case`, `contractions` jsonb (`{"dem":"zum"}`) | |
| `conjunction_info` | `lexeme_id` (PK), `word_order` | |
| `senses` | `id` uuid, `lexeme_id` (FK cascade), `order` smallint, `translations` text[] (1–3), `translations_search` (normalizado, para buscar), `note` (≤ 60, nullable), `reflexive` (`none`/`accusative`/`dative`), `prep_lexeme_id` (FK a `lexemes`, nullable), `prep_case` (nullable), `aux_override` (nullable), `example_de`, `example_es` (nullables), `owner_user_id` (nullable, FK `users` cascade), `created_at` | `owner_user_id` no nulo = sentido privado (`private: true`). `prep_lexeme_id` y `prep_case` van juntos o los dos nulos. Índice trigram en `translations_search` |
| `collections` | como en la v1 | |
| `collection_items` | `collection_id` (FK cascade), `sense_id` (FK cascade), `added_at` | PK `(collection_id, sense_id)` |
| `user_collections_saved` | como en la v1 | |
| `user_overrides`, `ai_usage`, `ai_cache`, `ai_jobs`, `maintenance_runs`, `sentences`, `sentence_senses` | | Se crean en su fase (`specs/ia-control.md`, `specs/correcciones.md`, `specs/frases.md`), cada una con su migración |

- **Clases cerradas sembradas:** artículos, pronombres, preposiciones y conjunciones se escriben una vez como datos del repo (`src/db/seed/closed-classes.ts`) y una migración de datos los inserta con `seeded = true`. Contenido mínimo:
  - Artículos: der, die, das, ein, kein (con sus traducciones: «el»; «la, los, las»; «lo, el»; «un, una»; «ningún, ninguna»).
  - Pronombres personales (ich, du, er, sie, es, wir, ihr, Sie), reflexivo (sich) y posesivos (mein, dein, sein, ihr, unser, euer, Ihr).
  - Preposiciones con su caso: acusativo (bis, durch, entlang, für, gegen, ohne, um), dativo (ab, aus, außer, bei, gegenüber, mit, nach, seit, von, zu), genitivo (anstatt, außerhalb, innerhalb, statt, trotz, während, wegen) y doble vía (an, auf, hinter, in, neben, über, unter, vor, zwischen). Contracciones: am, ans, aufs, beim, durchs, fürs, hinters, im, ins, übers, ums, unters, vom, vors, zum, zur.
  - Conjunciones: coordinantes (aber, denn, oder, sondern, und), adverbios con verbo en segunda posición (also, außerdem, dann, darum, deshalb, deswegen, sonst, trotzdem) y subordinantes (als, bevor, bis, da, damit, dass, nachdem, ob, obwohl, seit, sobald, während, weil, wenn).
  - Un sentido por lexema con sus traducciones al español (1–3, como cualquier sentido). *während* y *seit* existen como preposición y como conjunción (dos lexemas).
  - Formas declinadas que resuelven a su lexema sin IA (para `POST /words/enrich`): den, dem, des → der; einen, einem, einer, eines, eine → ein; keinen, keinem, keiner, keines, keine → kein; mich, mir → ich; dich, dir → du; ihn, ihm → er; uns → wir; euch → ihr; meinen, meinem, meiner, meines, meine → mein (igual para los demás posesivos).
- **`Lexeme` de la API** se construye con un único mapeador (`src/services/lexeme.mapper.ts` o similar) a partir de las filas; todas las rutas lo usan. Ordena los sentidos por `order` y aplica las correcciones del usuario cuando existan (`specs/correcciones.md`).

## Datos
- Semillas de tests (`tests/fixtures/`) reescritas en el modelo v2 con, al menos: los lexemas y sentidos de `specs/ejemplos-api/` (verlassen con sus dos sentidos, las dos *Bank*, Arzt, anrufen, krank, Leute, fahren con «ir» y «conducir», warten auf, Bus, Zug) y las clases cerradas sembradas.

## Interfaz
- Ninguna nueva por sí misma; las rutas están en `specs/diccionario-colecciones.md`.

## Criterios de aceptación
- AC-MODELO-01: sobre una base PGlite con las tablas v1 y datos (usuario, API key, palabras y colecciones), aplicar las migraciones deja solo las tablas v2 más `users` y `api_keys`, y el usuario y su API key siguen sirviendo para `GET /collections` (verify: test)
- AC-MODELO-02: sobre una base vacía, las migraciones crean todas las tablas v2 y las clases cerradas sembradas (al menos 5 artículos, 16 pronombres, 33 preposiciones y 27 conjunciones) (verify: test)
- AC-MODELO-03: se pueden guardar dos lexemas «Bank» sustantivo con plural «Bänke» y «Banken»; un segundo «Bank» con el mismo género y plural se rechaza por la restricción única (verify: test)
- AC-MODELO-04: un sustantivo con `number = both` sin `gender` o sin `plural`, o un sentido con `prep_lexeme_id` sin `prep_case`, se rechaza en la capa de servicio con un error claro (verify: test)
- AC-MODELO-05: borrar un lexema borra sus formas y sentidos; borrar un sentido lo quita de las colecciones que lo tenían (verify: test)
- AC-MODELO-06: la preposición sembrada «zu» tiene `governedCase: "dative"` y `contractions` `{"dem":"zum","der":"zur"}`; «in» tiene `two-way` y `{"dem":"im","das":"ins"}` (verify: test)
- AC-MODELO-07: el mapeador produce para cada lexema de los ejemplos `enrich-verlassen.json` y `search-bank.json` un objeto con exactamente las claves del ejemplo, los objetos de gramática que no corresponden a su `pos` a `null` y los sentidos ordenados por `order` (verify: test)
- AC-MODELO-08: `lemma_search` y `translations_search` se rellenan solos al insertar o actualizar («Bänke» → «baenke», «médico» se conserva y se encuentra buscando «medico») (verify: test)

## Fuera de alcance
- Migrar datos de la v1.
- Formas declinadas de sustantivos y adjetivos guardadas en la base de datos (las calcula la app).
