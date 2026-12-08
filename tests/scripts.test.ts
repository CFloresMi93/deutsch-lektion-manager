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
      // AC-DICC-11: the v2 scenario
      "OK    login de anna",
      "OK    enriquecer verlassen con el Gemini falso",
      "OK    ver los dos sentidos de verlassen",
      "OK    crear la colección «Ir al médico»",
      "OK    añadir «confiar en» y Arzt",
      "OK    leer con GET /collections/:id",
      "OK    leer con GET /collections/items",
      "OK    quitar el sentido «confiar en»",
      "OK    otro usuario lee la colección",
      "OK    otro usuario no puede escribir en ella",
      "OK    comunidad: enlazar la colección",
      "ESCENARIO OK",
    ]) {
      expect(out).toContain(step);
    }
    expect(out).not.toContain("FALLO");
    expect(code).toBe(0);
  }, 60_000);
});
