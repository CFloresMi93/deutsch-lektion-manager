// Fake replacement for the `@google/genai` package, installed by tests/preload.ts
// with mock.module. src/services/ai.service.ts keeps doing
// `new GoogleGenAI(...).models.generateContent(...)`; here that call returns a
// fixed response and is recorded instead of reaching Gemini. Production is untouched.
import type { WordOutput } from "../../src/validators/ai.validators";

export type GenerateContentParams = {
  model: string;
  contents: unknown;
  config?: Record<string, unknown>;
};

/** Any JSON answer: v1 `WordOutput` or v2 `EnrichOutput` (src/ai/schemas/enrich.ts). */
type Responder = (params: GenerateContentParams) => unknown;

// Fixed default answer: the verb "warten" with its fixed preposition "auf",
// plus its nominalisation "Warten" (exercises verb, preposition and noun rows).
export const DEFAULT_GEMINI_OUTPUT: WordOutput = {
  entries: [
    {
      type: "verb",
      wordData: { word: "warten", meanings: ["esperar", "aguardar"] },
      nounData: null,
      verbData: {
        verbType: "regular",
        isSeparable: false,
        prefix: null,
        present3sg: "wartet",
        preterite3sg: "wartete",
        perfectParticiple: "gewartet",
        auxiliary: "haben",
        reflexive: false,
        prepositionRules: [
          {
            word: "auf",
            governedCase: "two-way",
            fixedCase: "accusative",
            realMeaning: "sobre",
            verbMeaning: "esperar a alguien o algo",
          },
        ],
      },
      adjectiveData: null,
      conjunctionData: null,
      prepositionData: null,
    },
    {
      type: "noun",
      wordData: { word: "Warten", meanings: ["espera"] },
      nounData: { gender: "s", plural: "", isNDeclension: false },
      verbData: null,
      adjectiveData: null,
      conjunctionData: null,
      prepositionData: null,
    },
  ],
};

class FakeGeminiState {
  /** Every generateContent call the app made, in order. */
  readonly calls: GenerateContentParams[] = [];
  /** Requests that tried to reach a real Gemini endpoint (must stay 0). */
  realRequests = 0;
  private responder: Responder = () => structuredClone(DEFAULT_GEMINI_OUTPUT);

  /** Override the answer for the next calls (until reset()). */
  respondWith(responder: Responder | object) {
    this.responder =
      typeof responder === "function" ? (responder as Responder) : () => structuredClone(responder);
  }

  reset() {
    this.calls.length = 0;
    this.responder = () => structuredClone(DEFAULT_GEMINI_OUTPUT);
  }

  async generate(params: GenerateContentParams) {
    this.calls.push(params);
    const output = await this.responder(params);
    return { text: JSON.stringify(output) };
  }
}

export const fakeGemini = new FakeGeminiState();

/** Same surface ai.service.ts uses from the real SDK. */
export class GoogleGenAI {
  readonly models = {
    generateContent: (params: GenerateContentParams) => fakeGemini.generate(params),
  };
  constructor(_options?: { apiKey?: string }) {}
}

const GEMINI_HOSTS = ["generativelanguage.googleapis.com", "aiplatform.googleapis.com"];

/**
 * Wraps globalThis.fetch so any request to a Gemini host is counted and fails,
 * in case some code path bypasses the mocked SDK.
 */
export function installGeminiNetworkGuard() {
  const realFetch = globalThis.fetch;
  const guarded = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let host = "";
    try {
      host = new URL(url).hostname;
    } catch {
      // relative or invalid URL: not a Gemini request
    }
    if (GEMINI_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
      fakeGemini.realRequests++;
      throw new Error(`Blocked real Gemini request in tests: ${host}`);
    }
    return realFetch(input, init);
  }) as typeof fetch;
  globalThis.fetch = Object.assign(guarded, realFetch);
}
