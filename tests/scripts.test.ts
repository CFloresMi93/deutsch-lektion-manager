// AC-PRUEBAS-12 / AC-PRUEBAS-13: the smoke check and the automatic scenario run
// as their own processes (no bun test preload) over in-memory PGlite.
import { describe, expect, test } from "bun:test";

const ROOT = new URL("..", import.meta.url).pathname;

function run(script: string) {
  // Clean env: only what bun needs, so nothing from the test process or a .env leaks in.
  const proc = Bun.spawnSync(["bun", "run", script], {
    cwd: ROOT,
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "" },
  });
  return { code: proc.exitCode, out: proc.stdout.toString() };
}

describe("offline scripts", () => {
  test("smoke prints /health and /status with 200", () => {
    const { code, out } = run("scripts/smoke.ts");
    expect(out).toContain("GET /health -> 200");
    expect(out).toContain("GET /status -> 200");
    expect(code).toBe(0);
  }, 60_000);

  test("escenario prints one OK line per step and exits 0", () => {
    const { code, out } = run("scripts/escenario.ts");
    for (const step of [
      "OK    login de anna",
      "OK    crear colección",
      "OK    añadir palabras",
      "OK    leer palabras por colecciones",
      "OK    borrar una palabra",
    ]) {
      expect(out).toContain(step);
    }
    expect(out).not.toContain("FALLO");
    expect(code).toBe(0);
  }, 60_000);
});
