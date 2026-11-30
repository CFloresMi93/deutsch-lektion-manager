// Smoke check (run by init.sh): the Hono app over in-memory PGlite answers
// GET /health and GET /status. Exits 0 only if both answer 200.
import { call } from "./support/offline-app";

let failed = false;
for (const path of ["/health", "/status"]) {
  const { status, body } = await call("GET", path);
  console.log(`GET ${path} -> ${status} ${JSON.stringify(body)}`);
  if (status !== 200) failed = true;
}
process.exit(failed ? 1 : 0);
