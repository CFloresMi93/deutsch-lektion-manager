// Fake answers of the sentences prompt (src/ai/prompts/sentences.ts): reads the
// senses of a request and writes `count` valid sentences for each one, with a
// verb slot for verbs, a nominal slot for nouns and the plain word for the rest.
import type { GenerateContentParams } from "./fake-gemini";
import type { SentencePromptSense } from "../../src/ai/prompts/sentences";
import { SENTENCES_SYSTEM_INSTRUCTION } from "../../src/ai/prompts/sentences";
import type { GeneratedSentence, SentencesOutput } from "../../src/ai/schemas/sentences";
import { fakeGemini } from "./fake-gemini";

const NULL_FIELDS = {
  senseId: null, person: null, tense: null, clause: null, case: null, number: null,
  determiner: null, adjective: null, preposition: null, pronoun: null, text2: null,
} as const;

/** Words that make the sentences of one sense different. */
const TIMES = ["heute", "morgen", "gestern", "oft", "manchmal", "immer"];

/** The senses listed in a sentences request. */
export function requestedSenses(params: GenerateContentParams): SentencePromptSense[] {
  return String(params.contents)
    .split("\n")
    .slice(1)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as SentencePromptSense);
}

/** One valid sentence for `sense` (number `i` of its sentences). */
export function validSentence(sense: SentencePromptSense, i: number, extraSenseIds: string[] = []): GeneratedSentence {
  const time = TIMES[i % TIMES.length]!;
  const base = { senseId: sense.senseId, senseIds: [sense.senseId, ...extraSenseIds], es: `Frase ${i + 1} de ${sense.lemma}.` };
  const subject = { ...NULL_FIELDS, key: "S" as const, kind: "subject" as const, person: "1sg" as const, pronoun: true, text: "ich" };
  if (sense.pos === "verb") {
    const de = `Ich ${sense.lemma} ${time} sehr gern mit Freunden.`;
    return {
      ...base, de, accepted: [de],
      template: `{S} {V} ${time} sehr gern mit Freunden {V2}.`,
      slots: [
        subject,
        { ...NULL_FIELDS, key: "V", kind: "verb", senseId: sense.senseId, person: "1sg", tense: "praesens", clause: "main", text: sense.lemma },
      ],
    };
  }
  if (sense.pos === "noun") {
    const de = `Ich sehe ${time} den ${sense.lemma} in der Stadt.`;
    return {
      ...base, de, accepted: [de],
      template: `{S} sehe ${time} {N1} in der Stadt.`,
      slots: [
        subject,
        { ...NULL_FIELDS, key: "N1", kind: "nominal", senseId: sense.senseId, case: "accusative", number: "singular", determiner: "der", text: `den ${sense.lemma}` },
      ],
    };
  }
  const de = `Das ist ${time} wirklich sehr ${sense.lemma}.`;
  return { ...base, de, accepted: [de], template: de, slots: [] };
}

/** Answer to a sentences request: `count` valid sentences for each listed sense. */
export function sentencesAnswer(params: GenerateContentParams): SentencesOutput {
  return {
    sentences: requestedSenses(params).flatMap((sense) =>
      Array.from({ length: sense.count }, (_, i) => validSentence(sense, i)),
    ),
  };
}

/** The calls made by sentence jobs. */
export const sentenceCalls = () => fakeGemini.callsWith(SENTENCES_SYSTEM_INSTRUCTION);
