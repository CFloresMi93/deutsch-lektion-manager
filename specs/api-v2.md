# Contrato de la API v2 (común a backend y app)

## Propósito
Backend (`CFloresMi93/deutsch-lektion-manager`) y app (`CFloresMi93/deutsch-lektion-manager-unity`) se construyen con bucles distintos que no ven el código del otro. Este archivo es **idéntico en los dos repos** y fija la API v2: rutas, formas JSON y códigos de error. Los ejemplos de `specs/ejemplos-api/` (también idénticos en los dos repos) son la prueba compartida: el backend comprueba que sus respuestas encajan con ellos y la app que los parsea. Si este archivo y un ejemplo discrepan, manda este archivo y la discrepancia va a «Spec issues».

Sustituye a las rutas de palabras y de contenido de colecciones de la v1. Usuarios, Comunidad, `GET /collections` y `DELETE /collections/:id` siguen como en la v1; `POST /collections` y `PATCH /collections/:id` mantienen su entrada pero responden con la forma del detalle (ver «Colecciones»).

## Reglas comunes
- Cabecera `x-api-key` en todo salvo `/health`, `/status`, `/users/login`, `/users/register` y `/users/pow/challenge`. Sin clave o con una inválida: 401.
- Éxito: `{ "message": string, "data": ... }`. Error: `{ "message": string, "code": string }` con su estado HTTP. Los errores de validación de entrada siguen como en la v1 (400 con el cuerpo de `@hono/zod-validator`).
- Códigos de error nuevos: `WORD_NOT_FOUND` (404), `UNKNOWN_SENSE` (400), `INVALID_OVERRIDE` (400), `QUOTA_EXCEEDED` (429), `AI_UNAVAILABLE` (503), `AI_BAD_RESPONSE` (502), `NOT_FOUND` (404). Se mantienen `OWN_COLLECTION` (400) y los de la v1.
- Una escritura sobre una colección ajena responde 404 `NOT_FOUND`.
- Fechas en ISO 8601 UTC. Identificadores UUID.
- Campos opcionales: siempre presentes con `null`, nunca ausentes.

## Tipos

### Enumeraciones
| Campo | Valores |
|---|---|
| `pos` | `noun`, `verb`, `adjective`, `adverb`, `preposition`, `conjunction`, `pronoun`, `article`, `expression`, `other` |
| `gender` | `r` (der), `e` (die), `s` (das); `null` solo en sustantivos solo plural |
| `number` | `both`, `singular` (solo singular), `plural` (solo plural) |
| `verbClass` | `weak`, `strong`, `mixed`, `modal`, `irregular` |
| `auxiliary` | `haben`, `sein` |
| `governedCase` | `accusative`, `dative`, `genitive`, `two-way` |
| `case` | `nominative`, `accusative`, `dative`, `genitive` |
| `reflexive` | `none`, `accusative`, `dative` |
| `wordOrder` | `coordinating`, `adverb-v2`, `subordinating` |
| `person` | `1sg`, `2sg`, `3sg`, `1pl`, `2pl`, `3pl`, `formal` |
| `tense` | `praesens`, `praeteritum`, `perfekt`, `plusquamperfekt`, `futur1`, `konjunktiv2` |

### `Sense` (un significado con su uso)
```json
{
  "id": "uuid",
  "order": 0,
  "translations": ["confiar en"],
  "note": null,
  "reflexive": "accusative",
  "preposition": { "lexemeId": "uuid", "word": "auf", "case": "accusative" },
  "auxiliary": null,
  "exampleDe": "Ich verlasse mich auf dich.",
  "exampleEs": "Confío en ti.",
  "private": false
}
```
- `translations`: 1 a 3, en español, minúsculas, cada una una sola palabra o locución (sin «o», «/», comas ni paréntesis).
- `note`: aclaración corta (≤ 60 caracteres) o `null` («en sentido figurado», «coloquial»).
- `preposition`: la preposición que rige este uso y su caso fijo (`accusative`, `dative` o `genitive`), o `null`.
- `auxiliary`: solo cuando este uso cambia el auxiliar del verbo (*fahren*: «conducir» con `haben`); si no, `null`.
- `private`: `true` si el sentido solo existe para el usuario que lo creó con «Rehacer con IA».

### `Lexeme` (una palabra con su gramática)
```json
{
  "id": "uuid",
  "lemma": "anrufen",
  "pos": "verb",
  "noun": null,
  "verb": {
    "present2sg": "rufst an",
    "present3sg": "ruft an",
    "preterite3sg": "rief an",
    "participle": "angerufen",
    "auxiliary": "haben",
    "separablePrefix": "an",
    "verbClass": "strong"
  },
  "adjective": null,
  "preposition": null,
  "conjunction": null,
  "senses": [ /* Sense[] */ ],
  "overridden": false
}
```
- Exactamente uno de los objetos de gramática está relleno según `pos` (`noun`, `verb`, `adjective`, `preposition`, `conjunction`); los demás son `null`. `adverb`, `pronoun`, `article`, `expression` y `other` los tienen todos a `null`.
- `noun`: `{ "gender": "r"|"e"|"s"|null, "plural": string|null, "genitiveSingular": string|null, "number": "both"|"singular"|"plural", "nDeclension": boolean }`. `lemma` en nominativo singular con mayúscula (en solo plural, el plural). `plural` y `genitiveSingular` sin artículo (`"Ärzte"`, `"Arztes"`); `plural` es `null` en solo singular; `genitiveSingular` es `null` en solo plural.
- `verb`: formas sin pronombre. En separables, la forma de oración principal completa (`"ruft an"`); `lemma` es el infinitivo completo (`"anrufen"`); `separablePrefix` el prefijo o `null`. `participle` sin auxiliar.
- `adjective`: `{ "comparative": string|null, "superlative": string|null, "declinable": boolean }`. `superlative` en forma atributiva sin «am» (`"schnellste"`); `null` en adjetivos sin gradación.
- `preposition`: `{ "governedCase": governedCase, "contractions": { "dem": "zum", "der": "zur" } }` (`contractions` vacío `{}` si no tiene).
- `conjunction`: `{ "wordOrder": wordOrder }`.
- `overridden`: `true` si el usuario que pide tiene una corrección propia aplicada (ver «Correcciones»).
- Un `Lexeme` dentro de un `CollectionItem` va **sin** la clave `senses` (el sentido va aparte).

### `CollectionItem`
```json
{ "collectionId": "uuid", "addedAt": "2026-12-08T10:00:00.000Z", "lexeme": { /* Lexeme sin senses */ }, "sense": { /* Sense */ } }
```

### `Collection` (como en la v1)
`{ "id", "name", "description": string|null, "userId", "createdAt", "wordCount", "owner": boolean, "authorName" }`. `wordCount` cuenta los sentidos de la colección.

### `Sentence` (banco de frases)
```json
{
  "id": "uuid",
  "senseIds": ["uuid-warten-auf", "uuid-bus"],
  "de": "Gestern habe ich lange auf den Bus gewartet.",
  "es": "Ayer esperé mucho tiempo el autobús.",
  "template": "Gestern {V} {S} lange {P} {N1} {V2}.",
  "accepted": ["Gestern habe ich lange auf den Bus gewartet.", "Ich habe gestern lange auf den Bus gewartet."],
  "slots": [ /* Slot[] */ ]
}
```
- `template`: la frase con marcadores `{S}`, `{V}`, `{V2}`, `{R}`, `{P}`, `{N1}`, `{N2}`, `{N3}`. **Rellenar** = sustituir cada marcador por el `text` de su hueco y `{V2}` por `text2` del verbo (vacío si es `null`), unir espacios repetidos, quitar el espacio antes de `.`, `,`, `!`, `?` y poner en mayúscula la primera letra. Rellenar da exactamente `de`.
- Si el verbo del hueco está en oración principal, la plantilla lleva **siempre** `{V2}` en la posición final del verbo (aunque `text2` sea `null`), para que la app pueda cambiar a un tiempo compuesto; en subordinada no lleva `{V2}`.
- `accepted`: 1 a 4 traducciones alemanas aceptadas de `es`; la primera es siempre `de`.
- `Slot` (un objeto por marcador, con `key` igual al nombre del marcador):
  - Sujeto: `{ "key": "S", "kind": "subject", "person": person, "text": "ich", "pronoun": true }`. `pronoun: false` si el sujeto es un grupo nominal («der Arzt»); entonces no se cambia de persona.
  - Verbo: `{ "key": "V", "kind": "verb", "senseId": "uuid", "person": person, "tense": tense, "clause": "main"|"subordinate", "text": "habe", "text2": "gewartet" }`. En oración principal `text` es la parte conjugada y `text2` la que va al final (prefijo separable, participio o infinitivo; `null` si no hay). En subordinada todo va junto en `text` al final («gewartet habe») y `text2` es `null`. El verbo del hueco es siempre el verbo conjugado de su oración (no un infinitivo tras un modal).
  - Pronombre reflexivo: `{ "key": "R", "kind": "reflexive", "case": "accusative"|"dative", "text": "mich" }`.
  - Preposición del verbo: `{ "key": "P", "kind": "preposition", "senseId": "uuid del sentido del verbo", "text": "auf" }`.
  - Grupo nominal: `{ "key": "N1", "kind": "nominal", "senseId": "uuid del sentido del sustantivo", "case": case, "number": "singular"|"plural", "determiner": "der"|"ein"|"kein"|"mein"|"dein"|"sein"|"ihr"|"unser"|"euer"|"none", "adjective": string|null, "preposition": string|null, "text": "den Bus" }`. `adjective` es el lema del adjetivo que acompaña («neu») o `null`. `preposition` solo cuando el original va contraído («zum Arzt»: `"zu"`); entonces `text` incluye la preposición. Si no, la preposición queda fuera del hueco, en la plantilla.

### `AiQuota`
```json
{ "available": true, "resetsAt": "2026-12-09T08:00:00.000Z", "functions": { "chat": { "used": 3, "limit": 100 }, "collections": { "used": 1, "limit": 50 }, "rework": { "used": 0, "limit": 50 } } }
```
- `available`: `false` cuando el freno global está activo (cuota del proyecto de Gemini agotada en todos los modelos). `resetsAt`: medianoche del Pacífico siguiente (reinicio de la cuota de Gemini), que es también cuando se reinician las cuotas por usuario.

### `AiJob`
`{ "id", "kind": "collection"|"expand", "status": "queued"|"running"|"done"|"failed", "collectionId": string|null, "addedCount": number|null, "error": "NO_VALID_WORDS"|"AI_FAILED"|null, "createdAt" }`
- `addedCount`: sentidos añadidos a la colección; número cuando `status` es `done` (puede ser 0 al ampliar), `null` en los demás estados. `collectionId`: la colección creada o ampliada (al ampliar, desde que se acepta el trabajo).

## Rutas

### Sistema
- `GET /health` → `{ "status": "ok" }`. No consulta la base de datos.
- `GET /status` → como en la v1, y `database` gana `sizeBytes`, `limitBytes` y `usage` (0 a 1), y aparece `ai: { "available": boolean }`.

### Diccionario
- `POST /words/enrich` `{ "word": string (1–60), "context": string|null (≤ 200) }` → 200 `{ "source": "database"|"ai", "lexemes": Lexeme[] }`. 404 `WORD_NOT_FOUND` si no existe palabra alemana real; 503 `AI_UNAVAILABLE` si hace falta IA y el freno global está activo.
- `GET /words/search?q=<2–60>` → 200 `{ "lexemes": Lexeme[] }` (hasta 20). Busca en lemas y traducciones (ä = ae…), sin IA.
- `GET /lexemes/:id` → 200 `Lexeme`; 404 `NOT_FOUND`.
- Los `Lexeme` llevan aplicadas las correcciones del usuario que pide y sus sentidos privados.

### Colecciones
- `GET /collections/:id` → 200 `{ "collection": Collection, "items": CollectionItem[] }` (orden: `addedAt` ascendente).
- `GET /collections/items?ids=<uuid>,<uuid>…` (1–50 ids) → 200 `{ "items": CollectionItem[] }` (orden: colección en el orden de `ids`, después `addedAt`). Ids inexistentes se ignoran.
- `POST /collections/:id/items` `{ "senseIds": uuid[] (1–100) }` → 200 `{ "items": CollectionItem[] }` con los añadidos (los que ya estaban se ignoran sin error). Un sentido inexistente, o privado de otro usuario: 400 `UNKNOWN_SENSE` y no se añade ninguno.
- `DELETE /collections/:id/items/:senseId` → 200 `{ "removed": true }`; 404 `NOT_FOUND` si no estaba.
- `POST /collections` (201) y `PATCH /collections/:id` (200) responden **igual que `GET /collections/:id`**: `{ "collection": Collection, "items": CollectionItem[] }` (al crear, `items` vacío). Ejemplos `collection-create.json` y `collection-update.json`. Sus cuerpos de entrada no cambian.
- Se mantienen sin cambios: `GET /collections`, `DELETE /collections/:id` y las de Comunidad (`GET /collections/community`, `POST` y `DELETE /collections/:id/save`).

### Correcciones por usuario
- `PUT /lexemes/:id/override` `{ "noun": {...}|null, "verb": {...}|null, "adjective": {...}|null, "senses": [{ "id": uuid, "translations": string[]|null, "note": string|null }]|null }` (cada objeto de gramática con solo los campos que cambian) → 200 `Lexeme` con `overridden: true`. 400 `INVALID_OVERRIDE` si no pasa la validación del enriquecimiento.
- `POST /lexemes/:id/override/ai` `{ "comment": string|null (≤ 200) }` → 200 `Lexeme` con `overridden: true` (puede traer sentidos nuevos con `private: true`). Gasta cuota `rework`. 429 `QUOTA_EXCEEDED`, 503 `AI_UNAVAILABLE`.
- `DELETE /lexemes/:id/override` → 200 `Lexeme` sin la corrección. Los sentidos privados que estén en alguna colección se conservan; los demás se borran.

### IA
- `GET /ai/quota` → 200 `AiQuota` del usuario.
- `POST /ai/collections` `{ "topic": string|null (3–120), "text": string|null (20–1500), "size": 10|20|30 }` (exactamente uno de `topic` y `text`) → 202 `{ "jobId": uuid }`. Gasta cuota `collections` al aceptarse. 429, 503.
- `POST /ai/collections/:id/expand` `{ "size": 10|20|30, "hint": string|null (3–120) }` → 202 `{ "jobId": uuid }`. Solo el autor de la colección; colección ajena o inexistente: 404 `NOT_FOUND`. Gasta cuota `collections` al aceptarse. 429, 503. Ejemplos `ai-expand-accepted.json` y `ai-job-expand-done.json`.
- `GET /ai/jobs/:id` → 200 `AiJob`; 404 `NOT_FOUND` si no existe o es de otro usuario.
- `POST /ai/review` `{ "sentenceId": uuid, "answer": string (1–300) }` → 200 `{ "correct": boolean, "explanation": string, "added": boolean, "cached": boolean }`. Gasta cuota `rework` solo si no viene de caché. 404 si la frase no existe.
- `POST /ai/chat` `{ "mode": "translate"|"explain", "text": string (1–300), "previous": { "text": string, "answer": string (≤ 1500) }|null }` → 200:
  - `translate`: `{ "mode": "translate", "sourceLanguage": "es"|"de", "translation": string, "breakdown": [{ "surface": string, "lemma": string, "pos": pos }], "note": string|null, "cached": boolean }`. `breakdown` describe las palabras de la frase alemana (la original o la traducción).
  - `explain`: `{ "mode": "explain", "answer": string (≤ 120 palabras), "example": { "de": string, "es": string }|null, "cached": boolean }`.
  - Gasta cuota `chat` solo si no viene de caché. 429, 503.

### Frases
- `GET /sentences?collectionIds=<uuid>,…` (1–20) → 200 `{ "sentences": Sentence[], "preparing": uuid[] }`. `sentences`: todas las frases de los sentidos de esas colecciones. `preparing`: sentidos de esas colecciones con menos de 3 frases (se están generando). Cada frase devuelta suma 1 a su contador de uso.

### Rutas retiradas de la v1
`POST /collections/:id/words`, `DELETE /collections/erase-word`, `GET /collections/search`, `GET /words/by-collections`, `GET /words/by-ids`, `GET /words/exact`, `POST /words`, `POST /words/raw` y `POST /ai/enrich-word`: responden 404.

## Rutas de la v1 que siguen igual
Su forma no cambia, pero también tienen ejemplo compartido para que los dos repos la comprueben: `users-login.json` (`{ user: { id, name, email, createdAt, updatedAt }, apiKey: { key, expiresAt } }` dentro de `data`), `users-register.json` (igual, 201), `users-pow-challenge.json` (`{ nonce, difficulty }`), `collections-list.json` (array de `Collection`), `collection-delete.json` (la colección borrada sin `wordCount`, `owner` ni `authorName`), `community.json` (`{ items: [{ id, name, description, createdAt, wordCount, authorName, saved }], total }`), `community-save.json` (`Collection`) y `community-unsave.json` (`{ collectionId, userId }`). Como en todas las rutas, el contenido va dentro de `data`.

## Ejemplos compartidos
`specs/ejemplos-api/*.json`, cada uno `{ "route": "MÉTODO /ruta", "status": número, "body": {...} }` con el cuerpo completo de la respuesta (envoltorio incluido). Los dos repos tienen los mismos archivos.
