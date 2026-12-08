// AC-ENRIQ-08: the enrichment prompt holds the 8 trap examples and never asks for loose
// prefixes, nor for articles or pronouns as described output. Also checks the request
// and the structured-output schema (analysis first, fixed property order).
import { describe, expect, test } from "bun:test";
import {
  ENRICH_SYSTEM_INSTRUCTION,
  ENRICH_TRAP_EXAMPLES,
  buildEnrichRequest,
  buildEnrichRetryRequest,
} from "../../src/ai/prompts/enrich";
import { ENRICH_POS, ENRICH_RESPONSE_SCHEMA, EnrichOutputSchema } from "../../src/ai/schemas/enrich";

const prompt = ENRICH_SYSTEM_INSTRUCTION;

describe("enrichment prompt", () => {
  test("contains the 8 trap examples of the spec", () => {
    const expected: Record<string, string[]> = {
      verlassen: ["abandonar", "sich verlassen auf", "confiar en"],
      ärgern: ["enfadar", "sich ärgern über", "enfadarse por"],
      erinnern: ["recordar", "sich erinnern an", "acordarse de"],
      setzen: ["poner", "sich setzen", "sentarse"],
      fahren: ["auxiliary sein", "conducir", "auxiliary haben"],
      Bank: ["two noun lexemes", "Bänke", "Banken"],
      übersetzen: ["two verb lexemes", "inseparable", "traducir", "separablePrefix über", "cruzar"],
      bekommen: ["recibir", "never means convertirse"],
    };
    expect(ENRICH_TRAP_EXAMPLES.map((e) => e.input)).toEqual(Object.keys(expected));
    for (const [input, fragments] of Object.entries(expected)) {
      const line = prompt.split("\n").find((l) => l.startsWith(`- "${input}" -> `));
      expect(line).toBeDefined();
      for (const fragment of fragments) expect(line).toContain(fragment);
    }
  });

  test("states the sense rule for reflexive and prepositional uses", () => {
    expect(prompt).toContain(
      "If the reflexive use or the use with a preposition changes the meaning, it is another sense",
    );
    expect(prompt).toContain("Up to 4 senses per lexeme");
    expect(prompt).toContain("Each sense: 1 to 3 Spanish translations");
  });

  test("never asks for loose prefixes", () => {
    // "prefix" only appears about verbs (separable/inseparable prefix, separablePrefix).
    const uses = [...prompt.matchAll(/\S*prefix\S*/gi)].map((m) => m.index!);
    expect(uses.length).toBeGreaterThan(0);
    for (const index of uses) {
      const before = prompt.slice(Math.max(0, index - 12), index + 20);
      expect(before).toMatch(/(inseparable |separable |separablePrefix|separable\))/);
    }
    expect(ENRICH_POS as readonly string[]).not.toContain("prefix");
    expect(prompt).not.toMatch(/\bpos\b[^.\n]*\bprefix\b/i);
  });

  test("asks articles and pronouns only for lemma and pos, never described", () => {
    // "without article/pronoun" are form rules (plural, verb forms), not output requests.
    const lines = prompt
      .split("\n")
      .filter((l) => /\b(articles?|pronouns?)\b/i.test(l.replace(/without (article|pronoun)/gi, "")));
    expect(lines.length).toBe(1);
    expect(lines[0]).toContain("return only its lemma and pos");
    expect(lines[0]).toContain('"senses": []');
    // No v1 leftovers describing article or pronoun meanings.
    expect(prompt).not.toMatch(/'la', 'los', 'las'|nominativ/i);
  });

  test("is in English with a German/Spanish role", () => {
    expect(prompt).toContain("German lexicographer");
    expect(prompt).toContain("Spanish speakers");
    expect(prompt).toContain("evaluate both readings");
  });
});

describe("enrichment request and schema", () => {
  test("the request sends the prompt and the structured-output schema", () => {
    const request = buildEnrichRequest("  verlassen ");
    expect(request.contents).toBe('Input: "verlassen"');
    expect(request.config?.systemInstruction).toBe(prompt);
    expect(request.config?.responseMimeType).toBe("application/json");
    expect(request.config?.responseSchema).toBe(ENRICH_RESPONSE_SCHEMA);
  });

  test("analysis comes before entries and pos before the grammar objects", () => {
    const schema = ENRICH_RESPONSE_SCHEMA as any;
    expect(schema.$schema).toBeUndefined();
    expect(schema.propertyOrdering).toEqual(["analysis", "entries"]);
    expect(schema.properties.entries.items.propertyOrdering).toEqual([
      "lemma", "pos", "noun", "verb", "adjective", "senses",
    ]);
    const sense = schema.properties.entries.items.properties.senses.items;
    expect(sense.propertyOrdering).toEqual([
      "translations", "note", "reflexive", "preposition", "auxiliary", "exampleDe", "exampleEs",
    ]);
  });

  test("the retry request carries the entry and its errors", () => {
    const entry = EnrichOutputSchema.shape.entries.element.parse({
      lemma: "aufstehen", pos: "verb", noun: null, adjective: null,
      verb: { present2sg: "stehst auf", present3sg: "steht auf", preterite3sg: "stand auf", participle: "gestanden",
        auxiliary: "sein", separablePrefix: "auf", verbClass: "strong" },
      senses: [],
    });
    const request = buildEnrichRetryRequest("aufstehen", entry, ["verb.participle: must start with the prefix «auf»"]);
    expect(request.contents).toContain("- verb.participle: must start with the prefix «auf»");
    expect(request.contents).toContain('"participle":"gestanden"');
    expect(request.config?.systemInstruction).toBe(prompt);
  });
});
