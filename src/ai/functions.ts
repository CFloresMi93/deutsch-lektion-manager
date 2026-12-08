// Common execution of the AI functions (specs/01-architecture.md "Patrones de
// código", specs/ia-control.md): each function is data (models, quota, output
// schema, prompt builder, cache key) and they all run through `runAiFunction`:
// cache, brake, quota, call + validation, unit given back if anything fails.
import type { z } from "zod";
import { AppError, HTTP_STATUS } from "../lib/appError";
import { logger } from "../lib/logger";
import { aiBrakeState } from "./brake";
import { aiCacheStore, cacheKey } from "./cache";
import { geminiClient, type GenerateRequest } from "./client";
import type { QuotaFunction } from "./config";
import type { AiFunction } from "./models";
import { aiQuota } from "./quota";
import { toGeminiSchema } from "./schemas/gemini";

/** 502: the AI answered twice with something that does not fit the output schema. */
export class AiBadResponseError extends AppError {
  constructor() {
    super("The AI returned an invalid response", HTTP_STATUS.BAD_GATEWAY, "AI_BAD_RESPONSE");
  }
}

/** One AI function as data. Adding a function never touches the client or the runner. */
export interface AiFunctionDefinition<I, O> {
  /** Name and model list (key of `MODELS_BY_FUNCTION`). */
  readonly fn: AiFunction;
  /** Per-user quota spent by each non-cached call; null for functions without quota. */
  readonly quota: QuotaFunction | null;
  /** Output schema: sent to Gemini as `responseSchema` and used to validate the answer. */
  readonly output: z.ZodType<O>;
  /** Prompt and generation settings for `input` (the JSON output settings are added). */
  request(input: I): GenerateRequest;
  /** Normalized parts identifying `input` in the global cache; omitted or null = not cached. */
  cacheParts?(input: I): readonly unknown[] | null;
  /**
   * Content errors of an answer that fits `output` (empty = accepted). A
   * rejected answer is handled like a bad shape: one retry, then 502.
   */
  check?(output: O, input: I): readonly string[];
}

export interface AiFunctionResult<O> {
  value: O;
  cached: boolean;
}

/** Retries of a call whose answer does not fit the output schema. */
const BAD_RESPONSE_RETRIES = 1;

export const defineAiFunction = <I, O>(definition: AiFunctionDefinition<I, O>) => definition;

const geminiSchemas = new WeakMap<z.ZodType, Record<string, unknown>>();
function geminiSchemaOf(schema: z.ZodType): Record<string, unknown> {
  let converted = geminiSchemas.get(schema);
  if (!converted) {
    converted = toGeminiSchema(schema);
    geminiSchemas.set(schema, converted);
  }
  return converted;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Calls the AI and validates its answer, retrying once on a bad shape or a rejected content. */
async function callValidated<I, O>(definition: AiFunctionDefinition<I, O>, input: I): Promise<O> {
  const base = definition.request(input);
  const request: GenerateRequest = {
    ...base,
    config: {
      ...base.config,
      responseMimeType: "application/json",
      responseSchema: geminiSchemaOf(definition.output),
    },
  };
  for (let attempt = 0; attempt <= BAD_RESPONSE_RETRIES; attempt++) {
    const text = await geminiClient.generateText(definition.fn, request);
    const parsed = definition.output.safeParse(parseJson(text));
    if (!parsed.success) {
      logger.warn({ fn: definition.fn, attempt, issues: parsed.error.issues.length }, "AI answer does not fit its schema");
      continue;
    }
    const errors = definition.check?.(parsed.data, input) ?? [];
    if (errors.length === 0) return parsed.data;
    logger.warn({ fn: definition.fn, attempt, errors }, "AI answer rejected by its check");
  }
  throw new AiBadResponseError();
}

/**
 * Runs an AI function for `userId`: a cached answer is returned without the AI
 * or quota; otherwise the brake is checked (503), one unit is reserved (429),
 * the AI is called and validated (502 after one retry) and the answer cached.
 * Any failure after the reservation gives the unit back.
 */
export async function runAiFunction<I, O>(
  definition: AiFunctionDefinition<I, O>,
  input: I,
  userId: string | null,
): Promise<AiFunctionResult<O>> {
  const parts = definition.cacheParts?.(input) ?? null;
  const key = parts ? cacheKey(definition.fn, parts) : null;
  if (key) {
    const cached = await aiCacheStore.get<O>(key);
    if (cached !== undefined) return { value: cached, cached: true };
  }

  await aiBrakeState.assertAvailable();

  const call = () => callValidated(definition, input);
  let value: O;
  if (definition.quota) {
    if (!userId) throw new Error(`AI function '${definition.fn}' needs a user for its quota`);
    value = await aiQuota.consume(userId, definition.quota, call);
  } else {
    value = await call();
  }

  if (key) await aiCacheStore.set(key, definition.fn, value);
  return { value, cached: false };
}
