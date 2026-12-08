// Enrichment evals (evals/enrich.json, specs/enriquecimiento.md "Datos"): runs a fake
// Gemini output through the enrichment schema, the deterministic validation and the
// lexeme service, then compares what was stored with the expected lexemes of the case.
import { randomUUID } from "node:crypto";
import evalsFile from "../../evals/enrich.json";
import { geminiClient } from "../../src/ai/client";
import { buildEnrichRequest } from "../../src/ai/prompts/enrich";
import { isClosedClassEntry, parseEnrichOutput, toLexemeDraft } from "../../src/ai/schemas/enrich";
import { validateLexeme, type Pos, type PrepositionCase, type Reflexive } from "../../src/ai/validate/lexeme";
import { signatureOf } from "../../src/lib/lexeme-signature";
import { findLexemes } from "../../src/services/lexeme-records";
import { lexemesService } from "../../src/services/lexemes.service";
import { fakeGemini } from "./fake-gemini";

export interface ExpectedSense {
  reflexive: Reflexive;
  preposition: { word: string; case: PrepositionCase } | null;
  /** A translation that must appear in the sense. */
  translation: string;
  auxiliary?: "haben" | "sein";
}

export interface ExpectedLexeme {
  lemma: string;
  pos: Pos;
  signature: string;
  senses: ExpectedSense[];
}

export interface EvalCase {
  id: string;
  input: string;
  kind: "trap" | "normal";
  expected: { lexemes: ExpectedLexeme[]; forbiddenTranslations?: string[] };
  correct: unknown;
  broken?: { problem: string; output: unknown };
}

export const EVAL_CASES = evalsFile.cases as EvalCase[];

export interface EvalRun {
  /** Validation errors per rejected entry, keyed by `<lemma> (<pos>)`. */
  rejected: Map<string, string[]>;
  /** Mismatches between the stored lexemes and the expected ones (empty = pass). */
  mismatches: string[];
}

/**
 * Asks the fake Gemini for `input` (answering `output`), then validates and saves the
 * open-class entries as enrichment does and compares the result with `expected`.
 */
export async function runEval(input: string, output: unknown, expected: EvalCase["expected"]): Promise<EvalRun> {
  fakeGemini.respondWith(() => output);
  const text = await geminiClient.generateText("enrich", buildEnrichRequest(input));
  const { entries } = parseEnrichOutput(text);

  const context = await lexemesService.validationContext();
  const rejected = new Map<string, string[]>();
  const drafts = [];
  for (const entry of entries.filter((e) => !isClosedClassEntry(e))) {
    const result = validateLexeme(toLexemeDraft(entry), context);
    if (result.ok) drafts.push(result.lexeme);
    else rejected.set(`${entry.lemma} (${entry.pos})`, result.errors);
  }
  const saved = await lexemesService.saveMany(drafts);
  const ids = [...new Set(saved.map((s) => s.lexemeId))];
  const stored = await findLexemes(randomUUID(), ids);
  return { rejected, mismatches: compare(stored, expected) };
}

type StoredLexeme = Awaited<ReturnType<typeof findLexemes>>[number];

function compare(stored: StoredLexeme[], expected: EvalCase["expected"]): string[] {
  const mismatches: string[] = [];
  if (stored.length !== expected.lexemes.length) {
    mismatches.push(`lexemes: expected ${expected.lexemes.length}, stored ${stored.length}`);
  }
  expected.lexemes.forEach((want, i) => {
    const got = stored[i];
    const at = `lexeme ${i} (${want.lemma})`;
    if (!got) return;
    const signature = signatureOf(got);
    for (const [key, value] of [["lemma", got.lemma], ["pos", got.pos], ["signature", signature]] as const) {
      if (value !== want[key]) mismatches.push(`${at}.${key}: expected «${want[key]}», stored «${value}»`);
    }
    if (got.senses.length !== want.senses.length) {
      mismatches.push(`${at}.senses: expected ${want.senses.length}, stored ${got.senses.length}`);
    }
    want.senses.forEach((wantSense, j) => {
      const sense = got.senses[j];
      const where = `${at}.senses[${j}]`;
      if (!sense) return;
      const preposition = sense.preposition ? { word: sense.preposition.word, case: sense.preposition.case } : null;
      if (sense.reflexive !== wantSense.reflexive) mismatches.push(`${where}.reflexive: stored ${sense.reflexive}`);
      if (JSON.stringify(preposition) !== JSON.stringify(wantSense.preposition)) {
        mismatches.push(`${where}.preposition: stored ${JSON.stringify(preposition)}`);
      }
      if (!sense.translations.includes(wantSense.translation)) {
        mismatches.push(`${where}.translations: «${wantSense.translation}» missing in ${sense.translations.join(", ")}`);
      }
      if (wantSense.auxiliary && sense.auxiliary !== wantSense.auxiliary) {
        mismatches.push(`${where}.auxiliary: expected ${wantSense.auxiliary}, stored ${sense.auxiliary}`);
      }
    });
  });
  const translations = stored.flatMap((lexeme) => lexeme.senses.flatMap((sense) => sense.translations));
  for (const forbidden of expected.forbiddenTranslations ?? []) {
    if (translations.includes(forbidden)) mismatches.push(`forbidden translation «${forbidden}» stored`);
  }
  return mismatches;
}
