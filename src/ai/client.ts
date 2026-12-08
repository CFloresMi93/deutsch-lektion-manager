// The only module that talks to the Gemini SDK (specs/ia-control.md, AC-IA-11).
import { GoogleGenAI } from "@google/genai";
import { env } from "../validators/env";
import { logger } from "../lib/logger";
import { aiBrakeState, AiUnavailableError } from "./brake";
import { type AiFunction, modelsFor } from "./models";

/** Request for one generation; the model is chosen by the fallback loop. */
export type GenerateRequest = {
  contents: string;
  config?: {
    systemInstruction?: string;
    responseMimeType?: string;
    responseSchema?: unknown;
    temperature?: number;
    maxOutputTokens?: number;
  };
};

const RATE_LIMIT_COOLDOWN_MS = 65_000;
const BETWEEN_MODELS_DELAY_MS = 2_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type ErrorKind = "not-found" | "exhausted" | "rate-limited" | "other";

function classifyError(error: any): ErrorKind {
  const errorString = error?.toString() || "";
  const errorMessage = error?.message || "";
  const status = error?.status || error?.code;
  const text = `${errorMessage} ${errorString}`;

  if (
    status === 404 ||
    errorMessage.includes("no longer available") ||
    errorString.includes("404")
  ) {
    return "not-found";
  }
  // Daily quota of the model used up. A per-minute limit is only a rate limit.
  if (text.includes("RESOURCE_EXHAUSTED") && !text.includes("PerMinute")) {
    return "exhausted";
  }
  if (
    status === 429 ||
    status === 503 ||
    errorMessage.includes("RESOURCE_EXHAUSTED") ||
    errorMessage.includes("UNAVAILABLE") ||
    errorString.includes("429") ||
    errorString.includes("503")
  ) {
    return "rate-limited";
  }
  return "other";
}

export class GeminiClient {
  private readonly sdk = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  // Model health is shared by every function: a dead or rate-limited model is
  // skipped whichever list it comes from.
  private readonly cooldownUntil = new Map<string, number>();
  private readonly deadModels = new Set<string>();

  private available(models: readonly string[], now: number) {
    return models.filter(
      (m) => !this.deadModels.has(m) && (this.cooldownUntil.get(m) ?? 0) <= now,
    );
  }

  /**
   * Runs `operation` with the models of `fn` in order: a model that no longer
   * exists is dropped, a rate-limited or overloaded one cools down and the next
   * is tried; when all are cooling down it waits for the soonest (one retry).
   * While the global brake is active it fails with AI_UNAVAILABLE without
   * calling Gemini; when every live model answers RESOURCE_EXHAUSTED (daily
   * quota) it activates the brake until the next Pacific midnight.
   */
  async executeWithFallback<T>(
    fn: AiFunction,
    operation: (modelName: string) => Promise<T>,
  ): Promise<T> {
    await aiBrakeState.assertAvailable();
    const models = modelsFor(fn);
    const exhausted = new Set<string>();
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      let candidates = this.available(models, Date.now());

      if (candidates.length === 0) {
        const liveModels = models.filter((m) => !this.deadModels.has(m));
        if (liveModels.length === 0) break;

        const now = Date.now();
        const soonest = Math.min(...liveModels.map((m) => this.cooldownUntil.get(m) ?? 0));
        const waitMs = Math.max(0, Math.min(soonest - now, RATE_LIMIT_COOLDOWN_MS));
        if (waitMs > 0) {
          logger.warn(`All models cooling down. Waiting ${Math.round(waitMs / 1000)}s...`);
          await sleep(waitMs);
        }

        candidates = this.available(models, Date.now());
        if (candidates.length === 0) break;
      }

      for (const modelName of candidates) {
        try {
          return await operation(modelName);
        } catch (error: unknown) {
          lastError = error;
          const kind = classifyError(error);
          if (kind === "not-found") {
            this.deadModels.add(modelName);
            continue;
          }
          if (kind === "exhausted") {
            exhausted.add(modelName);
            this.cooldownUntil.set(modelName, Date.now() + RATE_LIMIT_COOLDOWN_MS);
            if (this.allExhausted(models, exhausted)) await this.activateBrake(exhausted);
            continue;
          }
          if (kind === "rate-limited") {
            this.cooldownUntil.set(modelName, Date.now() + RATE_LIMIT_COOLDOWN_MS);
            await sleep(BETWEEN_MODELS_DELAY_MS);
            continue;
          }
          throw error;
        }
      }
    }

    throw new Error(`All models failed. Last error: ${JSON.stringify(lastError)}`);
  }

  private allExhausted(models: readonly string[], exhausted: ReadonlySet<string>) {
    const live = models.filter((m) => !this.deadModels.has(m));
    return live.length > 0 && live.every((m) => exhausted.has(m));
  }

  /**
   * Every model is out of daily quota: the brake takes over until the reset,
   * so the models' in-memory cooldowns are cleared (they would outlive it).
   */
  private async activateBrake(exhausted: ReadonlySet<string>): Promise<never> {
    for (const model of exhausted) this.cooldownUntil.delete(model);
    await aiBrakeState.activate();
    throw new AiUnavailableError();
  }

  /** Generates text with the models of `fn`; fails on an empty answer. */
  generateText(fn: AiFunction, request: GenerateRequest): Promise<string> {
    return this.executeWithFallback(fn, async (modelName) => {
      const response = await this.sdk.models.generateContent({
        model: `models/${modelName}`,
        contents: request.contents,
        config: request.config as any,
      });
      if (!response.text) {
        throw new Error("Empty AI response");
      }
      return response.text;
    });
  }
}

export const geminiClient = new GeminiClient();
