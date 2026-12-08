-- Search keys for lexemes.lemma_search and senses.translations_search (generated
-- columns). Same result as searchKey() in src/lib/text.ts: NFC, inner whitespace
-- joined, opening ¿¡ and final punctuation dropped, lowercase, ä→ae ö→oe ü→ue
-- ß→ss, Spanish and other common accents removed (ñ kept). Uppercase letters
-- are folded too, in case lower() leaves them (C locale).
CREATE OR REPLACE FUNCTION search_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN translate(
  replace(replace(replace(replace(replace(replace(replace(replace(
    lower(
      regexp_replace(
        regexp_replace(
          regexp_replace(normalize(value, NFC), '[[:space:]]+', ' ', 'g'),
          '^[¿¡ ]+', ''),
        '[ .,;:!?…]+$', '')
    ),
    'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss'),
    'Ä', 'ae'), 'Ö', 'oe'), 'Ü', 'ue'), 'ẞ', 'ss'),
  'áàâãåāéèêëēíìîïīóòôõōúùûūýÿçÁÀÂÃÅĀÉÈÊËĒÍÌÎÏĪÓÒÔÕŌÚÙÛŪÝŸÇÑ',
  'aaaaaaeeeeeiiiiiooooouuuuyycaaaaaaeeeeeiiiiiooooouuuuyycñ'
);
--> statement-breakpoint
-- One key per translation, joined with " | " (array_to_string is only STABLE,
-- so generated columns call it through this IMMUTABLE wrapper).
CREATE OR REPLACE FUNCTION search_keys(value text[]) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN array_to_string(ARRAY(SELECT search_key(item) FROM unnest(value) AS item), ' | ');
