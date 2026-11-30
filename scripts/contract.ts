// `bun run contract`: writes contract/openapi.json from src/contract/.
// `bun run contract --check`: builds it in memory and exits 1, naming the routes
// that differ, if the file is missing or stale.
// `--file <path>` uses another file (tests only).
import { contractRoutes } from "../src/contract/routes";
import { buildOpenApi, diffContracts, serializeContract } from "../src/contract/openapi";

const args = process.argv.slice(2);
const check = args.includes("--check");
const fileIndex = args.indexOf("--file");
const fileArg = fileIndex >= 0 ? args[fileIndex + 1] : undefined;
const file = fileArg ?? new URL("../contract/openapi.json", import.meta.url).pathname;

const doc = buildOpenApi(contractRoutes);
const text = serializeContract(doc);

if (!check) {
  await Bun.write(file, text);
  console.log(`contract written: ${file}`);
  process.exit(0);
}

const current = Bun.file(file);
if (!(await current.exists())) {
  console.error(`contract check FAILED: ${file} does not exist (run bun run contract)`);
  process.exit(1);
}

const currentText = await current.text();
if (currentText === text) {
  console.log("contract up to date");
  process.exit(0);
}

let parsed: unknown;
try {
  parsed = JSON.parse(currentText);
} catch {
  console.error(`contract check FAILED: ${file} is not valid JSON (run bun run contract)`);
  process.exit(1);
}

const differences = diffContracts(doc, parsed);
console.error("contract check FAILED: contract/openapi.json is out of date (run bun run contract)");
for (const line of differences.length > 0 ? differences : ["formatting differs"]) {
  console.error(`  ${line}`);
}
process.exit(1);
