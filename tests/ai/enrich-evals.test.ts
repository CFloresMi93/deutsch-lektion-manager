// AC-ENRIQ-10: for every case of evals/enrich.json, the "correct" fake Gemini output
// run through validation and saving stores exactly the expected lexemes and senses.
// The broken outputs are caught: rejected by validation or not matching the case.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { useFreshDatabase } from "../support/pglite-client";
import { fakeGemini } from "../support/fake-gemini";
import { EVAL_CASES, runEval } from "../support/enrich-evals";
import { ENRICH_TRAP_EXAMPLES } from "../../src/ai/prompts/enrich";

beforeEach(async () => {
  await useFreshDatabase();
  fakeGemini.reset();
});
afterAll(() => fakeGemini.reset());

describe("evals/enrich.json", () => {
  test("has the 8 prompt traps and the 6 normal cases", () => {
    const traps = EVAL_CASES.filter((c) => c.kind === "trap").map((c) => c.input);
    expect(traps).toEqual(ENRICH_TRAP_EXAMPLES.map((e) => e.input));
    const normal = EVAL_CASES.filter((c) => c.kind === "normal").map((c) => c.input);
    expect(normal.sort()).toEqual(["Haus", "Mädchen", "aufstehen", "gehen", "schnell", "schön"].sort());
  });

  test("covers the three kinds of broken output of the spec", () => {
    const problems = new Set(EVAL_CASES.flatMap((c) => (c.broken ? [c.broken.problem] : [])));
    for (const problem of ["mixed-senses", "participle-prefix", "packed-translation"]) {
      expect(problems.has(problem)).toBe(true);
    }
  });
});

describe("correct outputs", () => {
  for (const evalCase of EVAL_CASES) {
    test(`${evalCase.input}: validates and saves exactly the expected lexemes`, async () => {
      const run = await runEval(evalCase.input, evalCase.correct, evalCase.expected);
      expect([...run.rejected]).toEqual([]);
      expect(run.mismatches).toEqual([]);
      expect(fakeGemini.calls).toHaveLength(1);
    });
  }
});

describe("broken outputs", () => {
  for (const evalCase of EVAL_CASES.filter((c) => c.broken)) {
    test(`${evalCase.input} (${evalCase.broken!.problem}) is rejected or detected`, async () => {
      const run = await runEval(evalCase.input, evalCase.broken!.output, evalCase.expected);
      expect(run.rejected.size + run.mismatches.length).toBeGreaterThan(0);
    });
  }

  test("a participle without the separable prefix fails validation", async () => {
    const aufstehen = EVAL_CASES.find((c) => c.input === "aufstehen")!;
    const run = await runEval("aufstehen", aufstehen.broken!.output, aufstehen.expected);
    expect(run.rejected.get("aufstehen (verb)")).toContain("verb.participle: must start with the prefix «auf»");
  });

  test("a translation with «/» fails validation", async () => {
    const schnell = EVAL_CASES.find((c) => c.input === "schnell")!;
    const run = await runEval("schnell", schnell.broken!.output, schnell.expected);
    expect(run.rejected.get("schnell (adjective)")?.join(" ")).toContain("«rápido/veloz»");
  });

  test("mixed senses with a common translation are merged into one", async () => {
    const verlassen = EVAL_CASES.find((c) => c.input === "verlassen")!;
    const run = await runEval("verlassen", verlassen.broken!.output, verlassen.expected);
    expect(run.rejected.size).toBe(0);
    expect(run.mismatches).toContain("lexeme 0 (verlassen).senses: expected 2, stored 1");
  });
});
