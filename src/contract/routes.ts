// Contract route registry: one entry per route of the Hono app, with its input
// validators (the ones in src/validators/) and every response it can send.
// Used by the OpenAPI generator (scripts/contract.ts) and by the tests; the
// server never serves it.
import { z } from "zod";
import { statusQuerySchema } from "../validators/status.validator";
import {
  createUserSchema,
  loginSchema,
  updateUserSchema,
} from "../validators/users.validator";
import {
  authResultSchema,
  errorBody,
  healthBody,
  messageBody,
  powChallengeSchema,
  statusSchema,
  successBody,
  userSchema,
  validationErrorBody,
} from "./schemas";

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface ContractResponse {
  description: string;
  schema: z.ZodType;
}

export interface ContractRoute {
  method: HttpMethod;
  /** Hono path, with `:param` segments, exactly as in `app.routes`. */
  path: string;
  summary: string;
  tag: string;
  /** Protected by authGuard (header `x-api-key`). */
  auth: boolean;
  request?: {
    query?: z.ZodObject;
    params?: z.ZodObject;
    json?: z.ZodType;
  };
  /** Every status code the route can answer, with its body. */
  responses: Record<number, ContractResponse>;
}

const internalError: Record<number, ContractResponse> = {
  500: {
    description: "Unexpected server error",
    schema: errorBody(["INTERNAL_ERROR"]),
  },
};

/**
 * Adds the responses every route of its kind shares: 400 from the input
 * validator, and 401/400 from authGuard on protected routes.
 */
export function defineRoute(input: ContractRoute): ContractRoute {
  const responses = { ...input.responses };
  const hasInput = Boolean(
    input.request?.query || input.request?.params || input.request?.json,
  );

  if (input.auth) {
    responses[401] = {
      description: "Missing, invalid or expired API key",
      schema: messageBody,
    };
  }

  if (hasInput && input.auth) {
    responses[400] = {
      description: "Invalid input, or malformed API key",
      schema: z.union([validationErrorBody, messageBody]),
    };
  } else if (hasInput) {
    responses[400] = { description: "Invalid input", schema: validationErrorBody };
  } else if (input.auth) {
    responses[400] = { description: "Malformed API key", schema: messageBody };
  }

  return { ...input, responses };
}

export const contractRoutes: ContractRoute[] = [
  //#region health and status
  defineRoute({
    method: "GET",
    path: "/health",
    summary: "Liveness check (no database)",
    tag: "status",
    auth: false,
    responses: {
      200: { description: "The process is running", schema: healthBody },
    },
  }),
  defineRoute({
    method: "GET",
    path: "/status",
    summary: "Backend and database status",
    tag: "status",
    auth: false,
    request: { query: statusQuerySchema },
    responses: {
      200: { description: "Backend is running", schema: successBody(statusSchema) },
      503: {
        description: "Database is unavailable",
        schema: errorBody(["DATABASE_UNAVAILABLE"]),
      },
      ...internalError,
    },
  }),
  //#endregion

  //#region users
  defineRoute({
    method: "POST",
    path: "/users/pow/challenge",
    summary: "Issue a proof-of-work challenge for registration",
    tag: "users",
    auth: false,
    responses: {
      200: { description: "Challenge issued", schema: successBody(powChallengeSchema) },
    },
  }),
  defineRoute({
    method: "POST",
    path: "/users/register",
    summary: "Register a user with a solved proof-of-work challenge",
    tag: "users",
    auth: false,
    request: { json: createUserSchema },
    responses: {
      201: {
        description: "User registered, with a new API key",
        schema: successBody(authResultSchema),
      },
      401: {
        description: "Proof of work missing, reused, expired or invalid",
        schema: errorBody(["POW_CHALLENGE_INVALID", "POW_CHALLENGE_EXPIRED", "POW_INVALID"]),
      },
      409: {
        description: "Email already registered",
        schema: errorBody(["DUPLICATE_RECORD"]),
      },
      503: {
        description: "User or API key cannot be stored",
        schema: errorBody(["USER_NOT_INSERTED", "APIKEY_NOT_ISSUED"]),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/users/login",
    summary: "Log in; replaces the user's API key with a new one",
    tag: "users",
    auth: false,
    request: { json: loginSchema },
    responses: {
      200: { description: "Login successful", schema: successBody(authResultSchema) },
      401: { description: "Invalid credentials", schema: errorBody(["INVALID_CREDENTIALS"]) },
      503: { description: "API key cannot be issued", schema: errorBody(["APIKEY_NOT_ISSUED"]) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "PATCH",
    path: "/users/me",
    summary: "Update the authenticated user",
    tag: "users",
    auth: true,
    request: { json: updateUserSchema },
    responses: {
      200: { description: "User updated", schema: successBody(userSchema) },
      409: { description: "Email already registered", schema: errorBody(["DUPLICATE_RECORD"]) },
      503: { description: "User cannot be updated", schema: errorBody(["USER_NOT_UPDATED"]) },
      ...internalError,
    },
  }),
  //#endregion
];
