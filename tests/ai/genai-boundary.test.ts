// AC-IA-11: every Gemini call goes through src/ai/. No file in src/, scripts/
// or index.ts outside src/ai/ may import @google/genai (tests/ are exempt; the
// offline scripts' `mock.module("@google/genai", ...)` is a mock, not a use).
import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../..");
const GENAI_IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']@google\/genai(?:\/[^"']*)?["']/;

function filesImportingGenai(root: string): string[] {
  const offenders: string[] = [];
  for (const pattern of ["src/**/*.{ts,tsx,js,mjs,cjs}", "scripts/**/*.{ts,tsx,js,mjs,cjs}", "*.{ts,js}"]) {
    for (const file of new Glob(pattern).scanSync({ cwd: root })) {
      const path = file.replaceAll("\\", "/");
      if (path.startsWith("src/ai/")) continue;
      const text = readFileSync(join(root, file), "utf8");
      if (GENAI_IMPORT.test(text)) offenders.push(path);
    }
  }
  return offenders.sort();
}

describe("@google/genai boundary", () => {
  test("only src/ai/ imports the Gemini SDK", () => {
    expect(filesImportingGenai(ROOT)).toEqual([]);
  });

  test("src/ai/client.ts is where it is imported", () => {
    const text = readFileSync(join(ROOT, "src/ai/client.ts"), "utf8");
    expect(GENAI_IMPORT.test(text)).toBe(true);
  });

  test("the pattern catches static, dynamic and require imports", () => {
    for (const line of [
      'import { GoogleGenAI } from "@google/genai";',
      "import type { Content } from '@google/genai';",
      'const m = await import("@google/genai");',
      'const m = require("@google/genai");',
      'import "@google/genai";',
    ]) {
      expect(GENAI_IMPORT.test(line)).toBe(true);
    }
    expect(GENAI_IMPORT.test('mock.module("@google/genai", () => ({}));')).toBe(false);
  });
});
