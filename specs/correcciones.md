# Correcciones por usuario

## Propósito
Si una palabra tiene un dato mal (una traducción, un plural, un auxiliar) o le falta un significado, el usuario la corrige para sí mismo, a mano o pidiéndole a la IA que la rehaga. La corrección solo le afecta a él: los demás siguen viendo la versión global.

## Comportamiento
- Tabla `user_overrides` (`user_id`, `lexeme_id`, `patch` jsonb, `updated_at`; PK `(user_id, lexeme_id)`).
- `patch` guarda solo lo que cambia: campos de `noun`, `verb` o `adjective`, y por sentido (`id`) `translations` y `note`. No cambia `lemma`, `pos` ni la identidad de un sentido (`reflexive`, preposición).
- El mapeador de `Lexeme` (`specs/modelo-datos.md`) aplica el `patch` del usuario que pide y pone `overridden: true`; para el resto de usuarios no cambia nada. Se aplica en todas las rutas que devuelven lexemas o items (diccionario, colecciones, items).
- `PUT /lexemes/:id/override`: fusiona el cuerpo con el `patch` existente, valida el resultado con la misma validación del enriquecimiento (`src/ai/validate/lexeme.ts`) y lo guarda. 400 `INVALID_OVERRIDE` con el motivo en `message` si no pasa.
- `POST /lexemes/:id/override/ai`: gasta cuota `rework`; llama a la IA con el prompt de enriquecimiento para ese lema, la versión actual (con el patch del usuario) y el `comment` del usuario («el significado que busco es confiar en»), pidiendo la versión corregida. El resultado se valida y:
  - las diferencias en gramática y en traducciones o notas de sentidos existentes van al `patch` del usuario;
  - los sentidos nuevos (uso distinto o sin traducciones en común) se crean como **sentidos privados** del usuario (`owner_user_id`);
  - si no hay ninguna diferencia, devuelve el lexema sin cambios (`overridden` como estuviera).
- `DELETE /lexemes/:id/override`: borra el `patch`; borra los sentidos privados de ese usuario en ese lexema que no estén en ninguna colección (los que sí estén se conservan, porque una colección pública los usa).
- La corrección no cambia `sentences` ni las respuestas de otros usuarios.

## Datos
- `user_overrides`; sentidos privados en `senses.owner_user_id`.
- Ejemplos `override-manual.json` y `override-ai.json`.

## Interfaz
- Rutas de `specs/api-v2.md`, «Correcciones por usuario».

## Criterios de aceptación
- AC-CORR-01: A cambia con `PUT` las traducciones del sentido de Arzt a «médico, doctor, facultativo»: A recibe `overridden: true` con esas traducciones en `GET /lexemes/:id`, `GET /words/search` y `GET /collections/:id`; B recibe las globales y `overridden: false` (verify: test)
- AC-CORR-02: un `PUT` con una traducción que contiene «/» o con un plural con artículo («die Ärzte») responde 400 `INVALID_OVERRIDE` y no guarda nada (verify: test)
- AC-CORR-03: dos `PUT` seguidos (primero plural, luego traducciones) acumulan los dos cambios en el mismo `patch` (verify: test)
- AC-CORR-04: `POST /override/ai` con el Gemini falso devolviendo un sentido nuevo «irse de» crea un sentido privado de A, visible para A y no para B en el diccionario, y responde con la forma de `override-ai.json` (verify: test)
- AC-CORR-05: `POST /override/ai` gasta una unidad de `rework`; con la cuota agotada responde 429 y con el freno global 503, sin llamar a Gemini (verify: test)
- AC-CORR-06: `DELETE /override` devuelve la versión global; un sentido privado que estaba en una colección de A se conserva y sigue en la colección; otro que no estaba en ninguna se borra (verify: test)
- AC-CORR-07: el `patch` nunca cambia `lemma`, `pos`, `reflexive` ni la preposición de un sentido: un `PUT` que lo intente responde 400 (verify: test)

## Fuera de alcance
- Que las correcciones de los usuarios mejoren la versión global.
- Revisión de correcciones por un administrador.
