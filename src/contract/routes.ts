// Contract route registry: one entry per route of the Hono app, with its input
// validators (the ones in src/validators/) and every response it can send.
// Used by the OpenAPI generator (scripts/contract.ts) and by the tests; the
// server never serves it.
import { z } from "zod";
import { WordInputSchema, WordOutputSchema } from "../validators/ai.validators";
import {
  associateWordsSchema,
  collectionIdParamSchema,
  collectionNameQuerySchema,
  communityQuerySchema,
  createCollectionSchema,
  eraseWordFromCollectionSchema,
  updateCollectionSchema,
} from "../validators/collections.validator";
import { statusQuerySchema } from "../validators/status.validator";
import {
  createUserSchema,
  loginSchema,
  updateUserSchema,
} from "../validators/users.validator";
import {
  getByCollectionIdsSchema,
  insertWordsSchema,
  wordExactQuerySchema,
  wordIdsQuerySchema,
  wordSearchQuerySchema,
} from "../validators/words.validator";
import {
  authResultSchema,
  collectionDetailSchema,
  collectionRowSchema,
  collectionSummarySchema,
  collectionWordRowSchema,
  communityPageSchema,
  savedLinkSchema,
  errorBody,
  groupedWordsSchema,
  healthBody,
  messageBody,
  powChallengeSchema,
  statusSchema,
  successBody,
  userSchema,
  validationErrorBody,
  wordEnrichmentSchema,
  wordRowSchema,
  wordSearchResultSchema,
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

/** Unique constraint violation (handleControllerError, Postgres 23505). */
const duplicateRecord: Record<number, ContractResponse> = {
  409: {
    description: "A record with these values already exists",
    schema: errorBody(["DUPLICATE_RECORD"]),
  },
};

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

  // An empty or malformed JSON body gets the same validator body (app.onError)
  const inputDescription = input.request?.json
    ? "Invalid input (also an empty or malformed JSON body)"
    : "Invalid input";

  if (hasInput && input.auth) {
    responses[400] = {
      description: `${inputDescription}, or malformed API key`,
      schema: z.union([validationErrorBody, messageBody]),
    };
  } else if (hasInput) {
    responses[400] = { description: inputDescription, schema: validationErrorBody };
  } else if (input.auth) {
    responses[400] = { description: "Malformed API key", schema: messageBody };
  }

  // A route's own 400 (a business error) is kept next to the generated one
  const own400 = input.responses[400];
  if (own400 && responses[400] !== own400) {
    const generated = responses[400]!;
    responses[400] = {
      description: `${own400.description}; or: ${generated.description}`,
      schema: z.union([own400.schema, generated.schema]),
    };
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

  //#region collections (all protected)
  defineRoute({
    method: "POST",
    path: "/collections",
    summary: "Create a collection owned by the authenticated user",
    tag: "collections",
    auth: true,
    request: { json: createCollectionSchema },
    responses: {
      201: { description: "Collection created", schema: successBody(collectionDetailSchema) },
      503: {
        description: "Collection cannot be stored",
        schema: errorBody(["COLLECTION_NOT_INSERTED"]),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/collections",
    summary: "Own collections (owner: true) and saved ones (owner: false)",
    tag: "collections",
    auth: true,
    responses: {
      200: {
        description: "Collections retrieved",
        schema: successBody(z.array(collectionSummarySchema)),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/collections/search",
    summary: "Search collections of every user by name (contains, case-insensitive)",
    tag: "collections",
    auth: true,
    request: { query: collectionNameQuerySchema },
    responses: {
      200: {
        description: "Collections retrieved",
        schema: successBody(z.array(collectionRowSchema)),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/collections/community",
    summary: "Other users' collections, newest first, searchable by name or description, paged",
    tag: "collections",
    auth: true,
    request: { query: communityQuerySchema },
    responses: {
      200: {
        description: "Page of community collections",
        schema: successBody(communityPageSchema),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/collections/:id/words",
    summary: "Add one or more words to an own collection",
    tag: "collections",
    auth: true,
    request: { params: collectionIdParamSchema, json: associateWordsSchema },
    responses: {
      201: {
        description: "Words added",
        schema: successBody(z.array(collectionWordRowSchema)),
      },
      404: {
        description: "Collection not found, or owned by another user",
        schema: errorBody(["COLLECTION_NOT_FOUND"]),
      },
      ...duplicateRecord,
      503: {
        description: "Words cannot be added",
        schema: errorBody(["WORDS_NOT_ASSCOAITED_COLLECTION"]),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/collections/:id/save",
    summary: "Save (link) another user's collection; saving it again is a no-op",
    tag: "collections",
    auth: true,
    request: { params: collectionIdParamSchema },
    responses: {
      200: {
        description: "Collection saved, in the GET /collections item shape (owner: false)",
        schema: successBody(collectionSummarySchema),
      },
      400: {
        description: "The collection belongs to the user",
        schema: errorBody(["OWN_COLLECTION"]),
      },
      404: { description: "Collection not found", schema: errorBody(["COLLECTION_NOT_FOUND"]) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "DELETE",
    path: "/collections/:id/save",
    summary: "Remove a saved link; the collection and its words stay",
    tag: "collections",
    auth: true,
    request: { params: collectionIdParamSchema },
    responses: {
      200: { description: "Saved link removed", schema: successBody(savedLinkSchema) },
      404: {
        description: "The collection was not saved by the user, or does not exist",
        schema: errorBody(["SAVED_COLLECTION_NOT_FOUND"]),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/collections/:id",
    summary: "One collection with its words; owner tells if it is the user's",
    tag: "collections",
    auth: true,
    request: { params: collectionIdParamSchema },
    responses: {
      200: { description: "Collection retrieved", schema: successBody(collectionDetailSchema) },
      404: { description: "Collection not found", schema: errorBody(["COLLECTION_NOT_FOUND"]) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "PATCH",
    path: "/collections/:id",
    summary: "Rename or change the description of an own collection",
    tag: "collections",
    auth: true,
    request: { params: collectionIdParamSchema, json: updateCollectionSchema },
    responses: {
      200: { description: "Collection updated", schema: successBody(collectionDetailSchema) },
      404: {
        description: "Collection not found, or owned by another user",
        schema: errorBody(["COLLECTION_NOT_UPDATED", "COLLECTION_NOT_FOUND"]),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "DELETE",
    path: "/collections/erase-word",
    summary: "Remove a word from an own collection (the removed row)",
    tag: "collections",
    auth: true,
    request: { json: eraseWordFromCollectionSchema },
    responses: {
      200: {
        description: "Word removed",
        schema: successBody(z.array(collectionWordRowSchema)),
      },
      404: {
        description:
          "Collection not found or owned by another user (COLLECTION_NOT_REMOVE), or the word is not in the collection (WORD_NOT_IN_COLLECTION)",
        schema: errorBody(["COLLECTION_NOT_REMOVE", "WORD_NOT_IN_COLLECTION"]),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "DELETE",
    path: "/collections/:id",
    summary: "Delete an own collection",
    tag: "collections",
    auth: true,
    request: { params: collectionIdParamSchema },
    responses: {
      200: { description: "Collection deleted", schema: successBody(collectionRowSchema) },
      404: {
        description: "Collection not found, or owned by another user",
        schema: errorBody(["COLLECTION_NOT_REMOVE"]),
      },
      ...internalError,
    },
  }),
  //#endregion

  //#region words (all protected)
  defineRoute({
    method: "POST",
    path: "/words",
    summary: "Insert words (existing word + type pairs are skipped); complete words grouped by type",
    tag: "words",
    auth: true,
    request: { json: insertWordsSchema },
    responses: {
      201: { description: "Words created", schema: successBody(groupedWordsSchema) },
      ...duplicateRecord,
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/words/raw",
    summary: "Insert words (existing word + type pairs are skipped); plain word rows",
    tag: "words",
    auth: true,
    request: { json: insertWordsSchema },
    responses: {
      201: { description: "Words created", schema: successBody(z.array(wordRowSchema)) },
      ...duplicateRecord,
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/words/by-ids",
    summary: "Complete words by id (comma-separated), grouped by type",
    tag: "words",
    auth: true,
    request: { query: wordIdsQuerySchema },
    responses: {
      200: { description: "Words retrieved", schema: successBody(groupedWordsSchema) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/words/search",
    summary: "Words containing the query, by relevance (empty under 2 characters)",
    tag: "words",
    auth: true,
    request: { query: wordSearchQuerySchema },
    responses: {
      200: {
        description: "Search results",
        schema: successBody(z.array(wordSearchResultSchema)),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/words/exact",
    summary: "Complete words whose German form or a meaning equals the query, grouped by type",
    tag: "words",
    auth: true,
    request: { query: wordExactQuerySchema },
    responses: {
      200: { description: "Words retrieved", schema: successBody(groupedWordsSchema) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/words/by-collections",
    summary: "Complete words of the given collections (comma-separated ids), grouped by type",
    tag: "words",
    auth: true,
    request: { query: getByCollectionIdsSchema },
    responses: {
      200: { description: "Words retrieved", schema: successBody(groupedWordsSchema) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/words/enrich",
    summary: "Resolve a word from the database, or create it with Gemini when missing",
    tag: "words",
    auth: true,
    request: { json: WordInputSchema },
    responses: {
      200: { description: "Word resolved", schema: successBody(wordEnrichmentSchema) },
      404: {
        description: "The AI found no real German word for the input",
        schema: errorBody(["UNKNOWN"]),
      },
      ...duplicateRecord,
      ...internalError,
    },
  }),
  //#endregion

  //#region ai
  defineRoute({
    method: "POST",
    path: "/ai/enrich-word",
    summary: "Analyse a word with Gemini without storing anything",
    tag: "ai",
    auth: true,
    request: { json: WordInputSchema },
    responses: {
      200: { description: "Word enriched", schema: successBody(WordOutputSchema) },
      ...internalError,
    },
  }),
  //#endregion
];
