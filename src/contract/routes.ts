// Contract route registry: one entry per route of the Hono app, with its input
// validators (the ones in src/validators/) and every response it can send.
// Used by the OpenAPI generator (scripts/contract.ts) and by the tests; the
// server never serves it.
import { z } from "zod";
import {
  addItemsSchema,
  collectionIdParamSchema,
  collectionItemParamSchema,
  collectionItemsQuerySchema,
  communityQuerySchema,
  createCollectionSchema,
  updateCollectionSchema,
} from "../validators/collections.validator";
import { enrichSchema, lexemeIdParamSchema, searchQuerySchema } from "../validators/dictionary.validator";
import { overrideAiSchema, overrideSchema } from "../validators/overrides.validator";
import { statusQuerySchema } from "../validators/status.validator";
import {
  aiChatSchema as aiChatRequestSchema,
  aiCollectionSchema,
  aiExpandSchema,
  aiJobIdParamSchema,
  aiReviewSchema as aiReviewRequestSchema,
} from "../validators/ai.validator";
import { sentencesQuerySchema } from "../validators/sentences.validator";
import {
  createUserSchema,
  loginSchema,
  updateUserSchema,
} from "../validators/users.validator";
import {
  authResultSchema,
  collectionDetailSchema,
  collectionItemListSchema,
  lexemeListSchema,
  enrichResultSchema,
  lexemeSchema,
  aiQuotaSchema,
  aiJobSchema,
  aiJobAcceptedSchema,
  aiReviewSchema,
  aiChatSchema,
  sentenceListSchema,
  collectionRowSchema,
  removedItemSchema,
  collectionSchema,
  communityPageSchema,
  savedLinkSchema,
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

/** 503 of every route that needs the AI while the global brake is active. */
const aiUnavailable: Record<number, ContractResponse> = {
  503: {
    description: "AI is resting until the daily quota resets (global brake)",
    schema: errorBody(["AI_UNAVAILABLE"]),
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
    summary: "Backend, database and AI availability status",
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
        schema: successBody(z.array(collectionSchema)),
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
  //#region dictionary
  defineRoute({
    method: "GET",
    path: "/words/search",
    summary: "Search lexemes by lemma or translation (q: 2-60 characters, normalized); exact matches first, then prefixes, then similar ones; up to 20, with the senses the user can see; never calls the AI",
    tag: "dictionary",
    auth: true,
    request: { query: searchQuerySchema },
    responses: {
      200: { description: "Words found", schema: successBody(lexemeListSchema) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/words/enrich",
    summary: "Lexemes of a word: a declined closed-class form or a stored lemma comes from the database; otherwise Gemini describes it (validated, one retry per broken entry) and it is saved for everyone",
    tag: "dictionary",
    auth: true,
    request: { json: enrichSchema },
    responses: {
      200: { description: "Words found", schema: successBody(enrichResultSchema) },
      404: { description: "No real German word for the input", schema: errorBody(["WORD_NOT_FOUND"]) },
      ...aiUnavailable,
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/lexemes/:id",
    summary: "One lexeme with the senses the user can see (global and own private ones)",
    tag: "dictionary",
    auth: true,
    request: { params: lexemeIdParamSchema },
    responses: {
      200: { description: "Lexeme found", schema: successBody(lexemeSchema) },
      404: { description: "Lexeme not found", schema: errorBody(["NOT_FOUND"]) },
      ...internalError,
    },
  }),
  //#endregion
  //#region User overrides (specs/correcciones.md)
  defineRoute({
    method: "PUT",
    path: "/lexemes/:id/override",
    summary: "Merges a correction into the user's patch of a lexeme; only that user sees it",
    tag: "overrides",
    auth: true,
    request: { params: lexemeIdParamSchema, json: overrideSchema },
    responses: {
      200: { description: "Override saved", schema: successBody(lexemeSchema) },
      400: {
        description: "The corrected lexeme fails the enrichment validation (reason in message)",
        schema: errorBody(["INVALID_OVERRIDE"]),
      },
      404: { description: "Lexeme not found", schema: errorBody(["NOT_FOUND"]) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/lexemes/:id/override/ai",
    summary: "Asks the AI to correct a lexeme for the user (spends rework): differences go to the user's patch, new senses become private senses",
    tag: "overrides",
    auth: true,
    request: { params: lexemeIdParamSchema, json: overrideAiSchema },
    responses: {
      200: { description: "Override saved", schema: successBody(lexemeSchema) },
      404: { description: "Lexeme not found", schema: errorBody(["NOT_FOUND"]) },
      429: { description: "Daily rework quota exceeded", schema: errorBody(["QUOTA_EXCEEDED"]) },
      502: { description: "The AI returned no valid entry for the lexeme twice", schema: errorBody(["AI_BAD_RESPONSE"]) },
      ...aiUnavailable,
      ...internalError,
    },
  }),
  defineRoute({
    method: "DELETE",
    path: "/lexemes/:id/override",
    summary: "Removes the user's correction and their private senses of the lexeme that no collection uses",
    tag: "overrides",
    auth: true,
    request: { params: lexemeIdParamSchema },
    responses: {
      200: { description: "Override removed", schema: successBody(lexemeSchema) },
      404: { description: "Lexeme not found", schema: errorBody(["NOT_FOUND"]) },
      ...internalError,
    },
  }),
  //#endregion
  //#region AI
  defineRoute({
    method: "GET",
    path: "/ai/quota",
    summary: "The user's AI quotas of the current Pacific day, the next reset and whether AI is available (global brake)",
    tag: "ai",
    auth: true,
    responses: {
      200: { description: "Quota", schema: successBody(aiQuotaSchema) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/ai/collections",
    summary: "Queues a job that builds a collection with one AI call from a topic or a German text (exactly one) and a size; spends one collections unit when accepted",
    tag: "ai",
    auth: true,
    request: { json: aiCollectionSchema },
    responses: {
      202: { description: "Job queued", schema: successBody(aiJobAcceptedSchema) },
      429: { description: "Daily collections quota exceeded (nothing queued)", schema: errorBody(["QUOTA_EXCEEDED"]) },
      ...aiUnavailable,
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/ai/collections/:id/expand",
    summary: "Queues a job that adds 10, 20 or 30 new senses to an own collection (optional hint), knowing its title, description and lemmas; spends one collections unit when accepted (shared with creating)",
    tag: "ai",
    auth: true,
    request: { params: collectionIdParamSchema, json: aiExpandSchema },
    responses: {
      202: { description: "Job queued", schema: successBody(aiJobAcceptedSchema) },
      404: { description: "Collection not found or owned by another user (nothing queued, no quota spent)", schema: errorBody(["NOT_FOUND"]) },
      429: { description: "Daily collections quota exceeded (nothing queued)", schema: errorBody(["QUOTA_EXCEEDED"]) },
      ...aiUnavailable,
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/ai/review",
    summary: "Reviews a German translation of a bank sentence: equal to an accepted answer needs no AI; otherwise the global cache or the AI (spends rework); a correct new answer joins accepted while it has fewer than 4",
    tag: "ai",
    auth: true,
    request: { json: aiReviewRequestSchema },
    responses: {
      200: { description: "Review", schema: successBody(aiReviewSchema) },
      404: { description: "Sentence not found", schema: errorBody(["NOT_FOUND"]) },
      429: { description: "Daily rework quota exceeded", schema: errorBody(["QUOTA_EXCEEDED"]) },
      502: { description: "The AI returned an invalid response twice", schema: errorBody(["AI_BAD_RESPONSE"]) },
      ...aiUnavailable,
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/ai/chat",
    summary: "Mini chat: translates a sentence (Spanish <-> German) with the German words broken down, or explains German grammar in Spanish; one optional previous exchange; global cache without previous, then the chat quota",
    tag: "ai",
    auth: true,
    request: { json: aiChatRequestSchema },
    responses: {
      200: { description: "Answer", schema: successBody(aiChatSchema) },
      429: { description: "Daily chat quota exceeded", schema: errorBody(["QUOTA_EXCEEDED"]) },
      502: { description: "The AI returned an invalid response twice", schema: errorBody(["AI_BAD_RESPONSE"]) },
      ...aiUnavailable,
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/ai/jobs/:id",
    summary: "State of one of the user's AI jobs: the collection it created or expanded and, when done, how many senses it added",
    tag: "ai",
    auth: true,
    request: { params: aiJobIdParamSchema },
    responses: {
      200: { description: "Job", schema: successBody(aiJobSchema) },
      404: { description: "Job not found or owned by another user", schema: errorBody(["NOT_FOUND"]) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "GET",
    path: "/sentences",
    summary: "Sentences of the senses of 1-20 collections (each once; every one served adds 1 to its use count) and the senses still lacking sentences (queued again); no AI call",
    tag: "sentences",
    auth: true,
    request: { query: sentencesQuerySchema },
    responses: {
      200: { description: "Sentences", schema: successBody(sentenceListSchema) },
      ...internalError,
    },
  }),
  //#endregion
  defineRoute({
    method: "GET",
    path: "/collections/items",
    summary: "Items of several collections (1-50 ids, comma-separated), grouped in the order of ids, then by addedAt; unknown ids are ignored",
    tag: "collections",
    auth: true,
    request: { query: collectionItemsQuerySchema },
    responses: {
      200: { description: "Items found", schema: successBody(collectionItemListSchema) },
      ...internalError,
    },
  }),
  defineRoute({
    method: "POST",
    path: "/collections/:id/items",
    summary: "Add senses (1-100) to an own collection; returns only the new items, the ones already in it are skipped",
    tag: "collections",
    auth: true,
    request: { params: collectionIdParamSchema, json: addItemsSchema },
    responses: {
      200: { description: "Items added", schema: successBody(collectionItemListSchema) },
      400: {
        description: "A sense does not exist or is another user's private sense; nothing was added",
        schema: errorBody(["UNKNOWN_SENSE"]),
      },
      404: {
        description: "Collection not found, or owned by another user",
        schema: errorBody(["COLLECTION_NOT_FOUND"]),
      },
      ...internalError,
    },
  }),
  defineRoute({
    method: "DELETE",
    path: "/collections/:id/items/:senseId",
    summary: "Remove a sense from an own collection",
    tag: "collections",
    auth: true,
    request: { params: collectionItemParamSchema },
    responses: {
      200: { description: "Item removed", schema: successBody(removedItemSchema) },
      404: {
        description: "Collection not found or owned by another user (COLLECTION_NOT_REMOVE), or the sense is not in it (NOT_FOUND)",
        schema: errorBody(["COLLECTION_NOT_REMOVE", "NOT_FOUND"]),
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
        schema: successBody(collectionSchema),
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
    summary: "One collection (owner tells if it is the user's) with its items, oldest first; any user can read it",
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

];
