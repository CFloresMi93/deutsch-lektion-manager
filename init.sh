#!/usr/bin/env bash
# Smoke check for the bucle loop. Never reads .env; uses fake, harmless env values.
# Target (specs/01-architecture.md): bun install, typecheck, contract --check, and
# the Hono app over in-memory PGlite answering /health and /status.
set -euo pipefail
cd "$(dirname "$0")"

command -v bun >/dev/null || { echo "FAIL: bun not found"; exit 1; }
echo "bun $(bun --version)"

bun install --frozen-lockfile >/dev/null 2>&1 || bun install >/dev/null
echo "OK deps installed"

if grep -q '"typecheck"' package.json; then
  bun run typecheck >/dev/null || { echo "FAIL: typecheck"; exit 1; }
  echo "OK typecheck"
fi

if grep -q '"contract"' package.json; then
  bun run contract --check || { echo "FAIL: contract out of date"; exit 1; }
  echo "OK contract up to date"
fi

export ENV=PROD
export DATABASE_URL="postgres://test@127.0.0.1:1/test"
export GEMINI_API_KEY="test"

if [ -f scripts/smoke.ts ]; then
  # P0 replaces this branch's target: app over PGlite, prints /health and /status
  bun run scripts/smoke.ts
else
  bun -e 'const { app } = await import("./src/app.ts");
const r = await app.request("/health");
console.log("GET /health ->", r.status, await r.text());
process.exit(r.status === 200 ? 0 : 1);'
fi
echo "SMOKE OK"
