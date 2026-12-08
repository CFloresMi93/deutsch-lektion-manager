// `bun run seed:closed-classes`: writes the closed-class data migration from
// src/db/seed/closed-classes.ts. `--check`: exits 1 if the migration is missing or stale.
import { CLOSED_CLASSES_MIGRATION, closedClassesSql } from "../src/db/seed/closed-classes-sql";

const file = new URL(`../${CLOSED_CLASSES_MIGRATION}`, import.meta.url).pathname;
const sql = closedClassesSql();

if (!process.argv.includes("--check")) {
  await Bun.write(file, sql);
  console.log(`closed classes written: ${CLOSED_CLASSES_MIGRATION}`);
  process.exit(0);
}

const current = Bun.file(file);
if ((await current.exists()) && (await current.text()) === sql) {
  console.log("closed classes migration up to date");
  process.exit(0);
}
console.error(`closed classes check FAILED: ${CLOSED_CLASSES_MIGRATION} is stale (run bun run seed:closed-classes)`);
process.exit(1);
