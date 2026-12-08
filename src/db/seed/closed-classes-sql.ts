/**
 * Builds the SQL of the closed-class data migration from ./closed-classes.ts. Pure and
 * deterministic: `bun run seed:closed-classes` writes it to MIGRATION_FILE and
 * `--check` (and tests) compare the file with it.
 */
import { CLOSED_CLASSES, closedClassKey, type ClosedClassLexeme } from "./closed-classes";

export const CLOSED_CLASSES_MIGRATION = "drizzle/0011_seed_closed_classes.sql";

const BREAKPOINT = "\n--> statement-breakpoint\n";

const literal = (value: string): string => `'${value.replaceAll("'", "''")}'`;
const textArray = (values: readonly string[]): string => `ARRAY[${values.map(literal).join(", ")}]::text[]`;
/** jsonb with sorted keys, so the output does not depend on object key order. */
const jsonb = (value: Record<string, string>): string =>
  `${literal(JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))))}::jsonb`;

const keyColumns = (entry: ClosedClassLexeme): string => {
  const key = closedClassKey(entry);
  return `${literal(key.lemma)}, ${literal(key.pos)}, ${literal(key.signature)}`;
};

/** INSERT ... SELECT that joins the VALUES rows to their lexeme by (lemma, pos, signature). */
function insertJoined(table: string, columns: string[], values: string[], rows: string[]): string {
  return [
    `INSERT INTO "${table}" (${["lexeme_id", ...columns].map((c) => `"${c}"`).join(", ")})`,
    `SELECT l."id", ${values.join(", ")}`,
    "FROM (VALUES",
    rows.map((row) => `  (${row})`).join(",\n"),
    `) AS v("lemma", "pos", "signature", ${columns.map((_, i) => `"c${i}"`).join(", ")})`,
    `JOIN "lexemes" l ON l."lemma" = v."lemma" AND l."pos" = v."pos"::"pos" AND l."signature" = v."signature";`,
  ].join("\n");
}

export function closedClassesSql(entries: readonly ClosedClassLexeme[] = CLOSED_CLASSES): string {
  const lexemes = [
    `INSERT INTO "lexemes" ("lemma", "pos", "signature", "seeded") VALUES`,
    entries.map((e) => `  (${keyColumns(e)}, true)`).join(",\n") + ";",
  ].join("\n");

  const prepositions = entries.filter((e) => e.preposition);
  const conjunctions = entries.filter((e) => e.conjunction);

  const statements = [
    lexemes,
    insertJoined(
      "preposition_info",
      ["governed_case", "contractions"],
      [`v."c0"::"governed_cases"`, `v."c1"`],
      prepositions.map((e) => `${keyColumns(e)}, ${literal(e.preposition!.governedCase)}, ${jsonb(e.preposition!.contractions)}`),
    ),
    insertJoined(
      "conjunction_info",
      ["word_order"],
      [`v."c0"::"word_order"`],
      conjunctions.map((e) => `${keyColumns(e)}, ${literal(e.conjunction!.wordOrder)}`),
    ),
    insertJoined(
      "senses",
      ["order", "translations", "note"],
      ["0", `v."c1"`, `v."c2"`],
      entries.map((e) => `${keyColumns(e)}, 0, ${textArray(e.translations)}, ${e.note ? literal(e.note) : "NULL::varchar"}`),
    ),
  ];

  return [
    "-- Generated from src/db/seed/closed-classes.ts by `bun run seed:closed-classes`. Do not edit.",
    "-- Closed word classes (specs/modelo-datos.md): articles, pronouns, prepositions and conjunctions.",
    statements.join(BREAKPOINT),
  ].join("\n") + "\n";
}
