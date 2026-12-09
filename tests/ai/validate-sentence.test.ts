// Deterministic sentence validation (specs/frases.md): the sentences of the API
// example pass as they are (AC-FRASES-03) and each rule rejects a broken one.
import { describe, expect, test } from "bun:test";
import {
  fillTemplate,
  sameAnswer,
  validateSentence,
  type RequestedSense,
  type SentenceDraft,
  type SentenceSlot,
} from "../../src/ai/validate/sentence";
import { apiExamples } from "../support/api-examples";

interface ExampleSentence extends SentenceDraft {
  id: string;
}

const example = apiExamples.find((e) => e.file === "sentences.json")!;
const exampleSentences = (example.body as { data: { sentences: ExampleSentence[] } }).data.sentences;

const toDraft = ({ id: _id, ...draft }: ExampleSentence): SentenceDraft => structuredClone(draft);
const [warten, fahren, verlassen] = exampleSentences.map(toDraft) as [SentenceDraft, SentenceDraft, SentenceDraft];

const verb = (senseId: string, lemma: string): RequestedSense => ({ senseId, pos: "verb", lemma, forms: [] });
const WARTEN = verb("d3929c1f-1ea6-5fff-9546-e7b3ea09c0e0", "warten");
const FAHREN = verb("9ecce9e4-118f-50b4-be2d-f7a29b6b3446", "fahren");
const VERLASSEN = verb("eed404ec-17d1-5c44-84fe-a85e20fa2b4b", "verlassen");
const BUS: RequestedSense = { senseId: "761a4b52-98f6-5d20-bff3-bed164d4103d", pos: "noun", lemma: "Bus", forms: [] };

function errorsOf(draft: SentenceDraft, requested: RequestedSense): string[] {
  const result = validateSentence(draft, requested);
  return result.ok ? [] : result.errors;
}

function expectRejected(draft: SentenceDraft, requested: RequestedSense, pattern: RegExp) {
  const errors = errorsOf(draft, requested);
  expect(errors.some((error) => pattern.test(error))).toBe(true);
}

describe("sentences.json (AC-FRASES-03)", () => {
  test("the three example sentences validate as they are", () => {
    expect(exampleSentences).toHaveLength(3);
    expect(errorsOf(warten, WARTEN)).toEqual([]);
    expect(errorsOf(fahren, FAHREN)).toEqual([]);
    expect(errorsOf(verlassen, VERLASSEN)).toEqual([]);
  });

  test("other senses of a sentence also validate (noun slot)", () => {
    expect(errorsOf(warten, BUS)).toEqual([]);
  });

  test("filling each template gives de", () => {
    for (const sentence of exampleSentences) {
      expect(fillTemplate(sentence.template, sentence.slots as SentenceSlot[])).toBe(sentence.de);
    }
  });
});

describe("fillTemplate", () => {
  test("joins spaces, drops the space before punctuation and capitalizes", () => {
    const filled = fillTemplate("{S} {V} heute {V2}, oder?", [
      { key: "S", kind: "subject", person: "1sg", text: "ich", pronoun: true },
      { key: "V", kind: "verb", senseId: WARTEN.senseId, person: "1sg", tense: "praesens", clause: "main", text: "warte", text2: null },
    ]);
    expect(filled).toBe("Ich warte heute, oder?");
  });
});

describe("sameAnswer", () => {
  test("ignores case, inner spaces and final punctuation", () => {
    expect(sameAnswer("ich  habe gewartet", "Ich habe gewartet.")).toBe(true);
    expect(sameAnswer("Ich habe gewartet", "Ich warte")).toBe(false);
  });
});

describe("broken sentences are rejected", () => {
  test("filled template differs from de", () => {
    expectRejected({ ...warten, de: "Gestern habe ich lange auf den Zug gewartet." }, WARTEN, /differs from de/);
  });

  test("marker repeated", () => {
    expectRejected({ ...warten, template: "Gestern {V} {S} {S} lange {P} {N1} {V2}." }, WARTEN, /\{S\} must appear exactly once/);
  });

  test("slot without marker", () => {
    expectRejected({ ...warten, template: "Gestern {V} ich lange {P} {N1} {V2}." }, WARTEN, /\{S\} must appear exactly once/);
  });

  test("marker without slot", () => {
    expectRejected({ ...warten, template: "Gestern {V} {S} lange {P} {N1} {N2} {V2}." }, WARTEN, /\{N2\} has no slot/);
  });

  test("main clause verb without {V2}", () => {
    expectRejected({ ...fahren, template: "Morgen {V} {S} mit {N1} {N2}." }, FAHREN, /without \{V2\}/);
  });

  test("subordinate clause verb with {V2}", () => {
    expectRejected({ ...verlassen, template: "Ich weiß, dass {S} {R} {P} mich {V} {V2}." }, VERLASSEN, /subordinate clause verb with \{V2\}/);
  });

  test("accepted[0] differs from de", () => {
    expectRejected({ ...warten, accepted: [...warten.accepted].reverse() }, WARTEN, /accepted\[0\] must equal de/);
  });

  test("more than 4 accepted", () => {
    const accepted = [warten.de, "A b c d e.", "B c d e f.", "C d e f g.", "D e f g h."];
    expectRejected({ ...warten, accepted }, WARTEN, /1 to 4/);
  });

  test("no accepted", () => {
    expectRejected({ ...warten, accepted: [] }, WARTEN, /1 to 4/);
  });

  test("accepted repeated under the answer checker", () => {
    const accepted = [warten.de, "gestern habe ich  lange auf den Bus gewartet"];
    expectRejected({ ...warten, accepted }, WARTEN, /repeated/);
  });

  test("senseIds without the requested sense", () => {
    expectRejected({ ...warten, senseIds: [BUS.senseId] }, WARTEN, /senseIds misses d3929c1f/);
  });

  test("senseIds without a slot's sense", () => {
    expectRejected({ ...warten, senseIds: [WARTEN.senseId] }, WARTEN, /senseIds misses 761a4b52/);
  });

  test("requested verb without its slot", () => {
    const other = verb("11111111-1111-4111-8111-111111111111", "fahren");
    expectRejected({ ...warten, senseIds: [...warten.senseIds, other.senseId] }, other, /no verb slot/);
  });

  test("requested noun without its nominal slot", () => {
    const zug: RequestedSense = { ...BUS, senseId: "6de303cc-686d-5e78-b4a4-e63fbc739128", lemma: "Zug" };
    expectRejected({ ...warten, senseIds: [...warten.senseIds, zug.senseId] }, zug, /no nominal slot/);
  });

  test("requested adverb must appear in de (lemma or form)", () => {
    const adverb = (lemma: string, forms: string[] = []): RequestedSense =>
      ({ senseId: "22222222-2222-4222-8222-222222222222", pos: "adverb", lemma, forms });
    const draft = { ...warten, senseIds: [...warten.senseIds, "22222222-2222-4222-8222-222222222222"] };
    expect(errorsOf(draft, adverb("gestern"))).toEqual([]);
    expect(errorsOf(draft, adverb("lang", ["lange"]))).toEqual([]);
    expectRejected(draft, adverb("heute"), /does not appear in de/);
    expectRejected(draft, adverb("lang"), /does not appear in de/);
  });

  test("fewer than 5 words", () => {
    const slots = warten.slots.filter((slot) => (slot as { key: string }).key !== "N1" && (slot as { key: string }).key !== "P");
    const de = "Gestern habe ich gewartet.";
    expectRejected({ ...warten, de, accepted: [de], template: "Gestern {V} {S} {V2}.", slots }, WARTEN, /4 words/);
  });

  test("more than 14 words", () => {
    const de = "Gestern habe ich wirklich sehr sehr lange und ganz ruhig mit meinem Bruder auf den Bus gewartet.";
    const template = "Gestern {V} {S} wirklich sehr sehr lange und ganz ruhig mit meinem Bruder {P} {N1} {V2}.";
    expectRejected({ ...warten, de, template, accepted: [de] }, WARTEN, /17 words/);
  });

  test("invalid enum in a slot", () => {
    const slots = structuredClone(warten.slots) as Record<string, unknown>[];
    slots[1]!.tense = "pluperfect";
    expectRejected({ ...warten, slots }, WARTEN, /slot 1 is invalid/);
  });

  test("unknown slot kind", () => {
    const slots = [...warten.slots, { key: "A", kind: "adjective", text: "neu" }];
    expectRejected({ ...warten, slots }, WARTEN, /slot 4 is invalid/);
  });

  test("preposition slot of another sense", () => {
    const slots = structuredClone(warten.slots) as Record<string, unknown>[];
    slots[2]!.senseId = BUS.senseId;
    expectRejected({ ...warten, slots }, WARTEN, /preposition slot not tied/);
  });

  test("subordinate verb with text2", () => {
    const slots = structuredClone(verlassen.slots) as Record<string, unknown>[];
    slots[3]!.text2 = "";
    expectRejected({ ...verlassen, slots }, VERLASSEN, /subordinate clause verb with text2/);
  });
});
