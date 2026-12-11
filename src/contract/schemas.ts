// Zod schemas of the response bodies as the app sends them today (JSON form:
// dates are ISO strings). They describe the real responses; never change a
// response to fit a schema here.
import { z } from "zod";
import {
  AUXILIARIES,
  GENDERS,
  GOVERNED_CASES,
  MAX_NOTE_LENGTH,
  MAX_TRANSLATIONS,
  NOUN_NUMBERS,
  POS_VALUES,
  PREPOSITION_CASES,
  REFLEXIVES,
  VERB_CLASSES,
  WORD_ORDERS,
} from "../ai/validate/lexeme";
import { CHAT_LANGUAGES } from "../ai/schemas/chat";
import {
  AI_JOB_ERRORS,
  AI_JOB_KINDS,
  AI_JOB_STATUSES,
  CASES,
  CLAUSES,
  DETERMINERS,
  NOMINAL_SLOT_KEYS,
  PERSONS,
  QUOTA_FUNCTIONS,
  SLOT_NUMBERS,
  TENSES,
} from "./values";

/** `{ message, data }`: every successful response except `GET /health`. */
export const successBody = <T extends z.ZodType>(data: T) =>
  z.strictObject({ message: z.string(), data });

/** `{ message, code }`: errors raised as AppError (handleControllerError). */
export const errorBody = (codes: [string, ...string[]]) =>
  z.strictObject({ message: z.string(), code: z.enum(codes) });

/** `{ message }`: errors written directly by authGuard and the 404 handler. */
export const messageBody = z.strictObject({ message: z.string() });

/** Body that @hono/zod-validator sends when the input does not validate (400). */
export const validationErrorBody = z.strictObject({
  success: z.literal(false),
  error: z.strictObject({
    name: z.literal("ZodError"),
    // JSON text of the Zod issues
    message: z.string(),
  }),
});

const isoDateTime = z.iso.datetime({ offset: true });

/** A user without its password hash. */
export const userSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});

/** Plain API key, returned only on register and login. */
export const apiKeySchema = z.strictObject({
  key: z.string(),
  expiresAt: isoDateTime,
});

export const authResultSchema = z.strictObject({
  user: userSchema,
  apiKey: apiKeySchema,
});

export const healthBody = z.strictObject({ status: z.literal("ok") });

export const statusSchema = z.strictObject({
  status: z.literal("ok"),
  database: z.strictObject({
    status: z.literal("up"),
    latencyMs: z.number().int(),
    sizeBytes: z.number().int(),
    limitBytes: z.number().int(),
    /** sizeBytes / limitBytes (0 to 1; above 1 when over the limit) */
    usage: z.number().min(0),
  }),
  ai: z.strictObject({ available: z.boolean() }),
  timestamp: isoDateTime,
  // only with ?verbose=true
  uptimeSeconds: z.number().int().optional(),
  version: z.string().optional(),
});

export const powChallengeSchema = z.strictObject({
  nonce: z.string(),
  difficulty: z.number().int(),
});

//#region collections

/** A `collections` table row. */
export const collectionRowSchema = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: isoDateTime,
});

/**
 * A collection as the API shows it (GET /collections item, POST /collections/:id/save,
 * GET /collections/:id `collection`). `wordCount` counts its items (senses).
 */
export const collectionSchema = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: isoDateTime,
  wordCount: z.number().int(),
  // true when the authenticated user created it
  owner: z.boolean(),
  // `name` of the collection's author (the user's own name on owner: true)
  authorName: z.string(),
});

/** DELETE /collections/:id/save: the removed link row. */
export const savedLinkSchema = z.strictObject({
  userId: z.uuid(),
  collectionId: z.uuid(),
});

/** GET /collections/community item: another user's collection. */
export const communityCollectionSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: isoDateTime,
  // `name` of the author
  authorName: z.string(),
  wordCount: z.number().int(),
  // true when the authenticated user already saved it
  saved: z.boolean(),
});

/** GET /collections/community page: `total` counts every match, unpaged. */
export const communityPageSchema = z.strictObject({
  items: z.array(communityCollectionSchema),
  total: z.number().int(),
});

//#endregion

//#region v2 lexemes (specs/api-v2.md)

const senseCase = z.enum(PREPOSITION_CASES);

/** Preposition that governs one use of a word, with its fixed case. */
export const sensePrepositionSchema = z.strictObject({
  lexemeId: z.uuid(),
  word: z.string(),
  case: senseCase,
});

/** One meaning of a lexeme with its use. */
export const senseSchema = z.strictObject({
  id: z.uuid(),
  order: z.number().int().nonnegative(),
  translations: z.array(z.string()).min(1).max(MAX_TRANSLATIONS),
  note: z.string().max(MAX_NOTE_LENGTH).nullable(),
  reflexive: z.enum(REFLEXIVES),
  preposition: sensePrepositionSchema.nullable(),
  auxiliary: z.enum(AUXILIARIES).nullable(),
  exampleDe: z.string().nullable(),
  exampleEs: z.string().nullable(),
  private: z.boolean(),
});

export const lexemeNounSchema = z.strictObject({
  gender: z.enum(GENDERS).nullable(),
  plural: z.string().nullable(),
  genitiveSingular: z.string().nullable(),
  number: z.enum(NOUN_NUMBERS),
  nDeclension: z.boolean(),
});

export const lexemeVerbSchema = z.strictObject({
  present2sg: z.string(),
  present3sg: z.string(),
  preterite3sg: z.string(),
  participle: z.string(),
  auxiliary: z.enum(AUXILIARIES),
  separablePrefix: z.string().nullable(),
  verbClass: z.enum(VERB_CLASSES),
});

export const lexemeAdjectiveSchema = z.strictObject({
  comparative: z.string().nullable(),
  superlative: z.string().nullable(),
  declinable: z.boolean(),
});

export const lexemePrepositionSchema = z.strictObject({
  governedCase: z.enum(GOVERNED_CASES),
  contractions: z.record(z.string(), z.string()),
});

export const lexemeConjunctionSchema = z.strictObject({
  wordOrder: z.enum(WORD_ORDERS),
});

const lexemeShape = {
  id: z.uuid(),
  lemma: z.string(),
  pos: z.enum(POS_VALUES),
  noun: lexemeNounSchema.nullable(),
  verb: lexemeVerbSchema.nullable(),
  adjective: lexemeAdjectiveSchema.nullable(),
  preposition: lexemePrepositionSchema.nullable(),
  conjunction: lexemeConjunctionSchema.nullable(),
};

/** A lexeme without `senses`, as it goes inside a `CollectionItem`. */
export const lexemeHeaderSchema = z.strictObject({ ...lexemeShape, overridden: z.boolean() });

/** A word with its grammar and its senses sorted by `order`. */
export const lexemeSchema = z.strictObject({
  ...lexemeShape,
  senses: z.array(senseSchema),
  overridden: z.boolean(),
});

/** One sense of a collection with its lexeme. */
export const collectionItemSchema = z.strictObject({
  collectionId: z.uuid(),
  addedAt: isoDateTime,
  lexeme: lexemeHeaderSchema,
  sense: senseSchema,
});

/** GET /collections/:id (also POST /collections and PATCH /collections/:id): the collection and its items by `addedAt`. */
export const collectionDetailSchema = z.strictObject({
  collection: collectionSchema,
  items: z.array(collectionItemSchema),
});

/** GET /collections/items and POST /collections/:id/items: a list of items. */
/** GET /words/search. */
export const lexemeListSchema = z.strictObject({
  lexemes: z.array(lexemeSchema),
});

/** POST /words/enrich: where the lexemes come from and the lexemes. */
export const enrichResultSchema = z.strictObject({
  source: z.enum(["database", "ai"]),
  lexemes: z.array(lexemeSchema),
});

export const collectionItemListSchema = z.strictObject({
  items: z.array(collectionItemSchema),
});

/** DELETE /collections/:id/items/:senseId. */
export const removedItemSchema = z.strictObject({
  removed: z.literal(true),
});

//#endregion

//#region v2 sentences and AI (specs/api-v2.md)

const subjectSlotSchema = z.strictObject({
  key: z.literal("S"),
  kind: z.literal("subject"),
  person: z.enum(PERSONS),
  text: z.string(),
  // false for a noun phrase subject ("der Arzt"): its person does not change
  pronoun: z.boolean(),
});

const verbSlotSchema = z.strictObject({
  key: z.literal("V"),
  kind: z.literal("verb"),
  senseId: z.uuid(),
  person: z.enum(PERSONS),
  tense: z.enum(TENSES),
  clause: z.enum(CLAUSES),
  text: z.string(),
  // part at the end of a main clause (prefix, participle, infinitive)
  text2: z.string().nullable(),
});

const reflexiveSlotSchema = z.strictObject({
  key: z.literal("R"),
  kind: z.literal("reflexive"),
  case: z.enum(PREPOSITION_CASES).exclude(["genitive"]),
  text: z.string(),
});

const prepositionSlotSchema = z.strictObject({
  key: z.literal("P"),
  kind: z.literal("preposition"),
  // the verb's sense that governs the preposition
  senseId: z.uuid(),
  text: z.string(),
});

const nominalSlotSchema = z.strictObject({
  key: z.enum(NOMINAL_SLOT_KEYS),
  kind: z.literal("nominal"),
  senseId: z.uuid(),
  case: z.enum(CASES),
  number: z.enum(SLOT_NUMBERS),
  determiner: z.enum(DETERMINERS),
  adjective: z.string().nullable(),
  // only when the original is contracted ("zum Arzt": "zu")
  preposition: z.string().nullable(),
  text: z.string(),
});

/** One marker of a sentence template with its text. */
export const sentenceSlotSchema = z.discriminatedUnion("kind", [
  subjectSlotSchema,
  verbSlotSchema,
  reflexiveSlotSchema,
  prepositionSlotSchema,
  nominalSlotSchema,
]);

/** A sentence of the bank: filling `template` with `slots` gives `de`. */
export const sentenceSchema = z.strictObject({
  id: z.uuid(),
  senseIds: z.array(z.uuid()).min(1),
  de: z.string(),
  es: z.string(),
  template: z.string(),
  accepted: z.array(z.string()).min(1).max(4),
  slots: z.array(sentenceSlotSchema),
});

/** GET /sentences: the sentences of some collections and the senses still being prepared. */
export const sentenceListSchema = z.strictObject({
  sentences: z.array(sentenceSchema),
  preparing: z.array(z.uuid()),
});

const quotaUsageSchema = z.strictObject({
  used: z.number().int().nonnegative(),
  limit: z.number().int().nonnegative(),
});

/** The user's AI quotas of the day and the global brake. */
export const aiQuotaSchema = z.strictObject({
  available: z.boolean(),
  resetsAt: isoDateTime,
  functions: z.strictObject(
    Object.fromEntries(QUOTA_FUNCTIONS.map((fn) => [fn, quotaUsageSchema])) as Record<
      (typeof QUOTA_FUNCTIONS)[number],
      typeof quotaUsageSchema
    >,
  ),
});

/** A queued AI job (POST /ai/collections, POST /ai/collections/:id/expand). */
export const aiJobSchema = z.strictObject({
  id: z.uuid(),
  kind: z.enum(AI_JOB_KINDS),
  status: z.enum(AI_JOB_STATUSES),
  collectionId: z.uuid().nullable(),
  /** Senses added to the collection: a number when done (0 is possible when expanding), null otherwise. */
  addedCount: z.number().int().nonnegative().nullable(),
  error: z.enum(AI_JOB_ERRORS).nullable(),
  createdAt: isoDateTime,
});

/** 202 of POST /ai/collections and POST /ai/collections/:id/expand. */
export const aiJobAcceptedSchema = z.strictObject({
  jobId: z.uuid(),
});

/** POST /ai/review: the AI's (or the accepted list's) verdict on a translation. */
export const aiReviewSchema = z.strictObject({
  correct: z.boolean(),
  explanation: z.string(),
  added: z.boolean(),
  cached: z.boolean(),
});

/** One word of the German sentence in a chat translation. */
export const aiChatWordSchema = z.strictObject({
  surface: z.string(),
  lemma: z.string(),
  pos: z.enum(POS_VALUES),
});

/** POST /ai/chat, mode translate: the translation and the German sentence word by word. */
export const aiChatTranslateSchema = z.strictObject({
  mode: z.literal("translate"),
  sourceLanguage: z.enum(CHAT_LANGUAGES),
  translation: z.string(),
  breakdown: z.array(aiChatWordSchema),
  note: z.string().nullable(),
  cached: z.boolean(),
});

/** POST /ai/chat, mode explain: a short answer in Spanish with an optional example. */
export const aiChatExplainSchema = z.strictObject({
  mode: z.literal("explain"),
  answer: z.string(),
  example: z.strictObject({ de: z.string(), es: z.string() }).nullable(),
  cached: z.boolean(),
});

/** POST /ai/chat: the answer of either mode. */
export const aiChatSchema = z.discriminatedUnion("mode", [aiChatTranslateSchema, aiChatExplainSchema]);

//#endregion

//#region named schemas

/**
 * Response schemas with a name: the generator moves them to
 * `components.schemas` and points to them with `$ref`, so clients get one
 * named type per shape.
 */
export const contractSchemas = z.registry<{ id: string }>();

/** Every named shape; all of them are in `components.schemas`, used by a route or not yet. */
export const namedSchemas: Record<string, z.ZodType> = {
  User: userSchema,
  ApiKey: apiKeySchema,
  AuthResult: authResultSchema,
  Status: statusSchema,
  PowChallenge: powChallengeSchema,
  Collection: collectionSchema,
  CollectionRow: collectionRowSchema,
  CollectionDetail: collectionDetailSchema,
  CommunityCollection: communityCollectionSchema,
  CommunityPage: communityPageSchema,
  SavedLink: savedLinkSchema,
  Sense: senseSchema,
  SensePreposition: sensePrepositionSchema,
  LexemeNoun: lexemeNounSchema,
  LexemeVerb: lexemeVerbSchema,
  LexemeAdjective: lexemeAdjectiveSchema,
  LexemePreposition: lexemePrepositionSchema,
  LexemeConjunction: lexemeConjunctionSchema,
  LexemeHeader: lexemeHeaderSchema,
  Lexeme: lexemeSchema,
  LexemeList: lexemeListSchema,
  EnrichResult: enrichResultSchema,
  CollectionItem: collectionItemSchema,
  CollectionItemList: collectionItemListSchema,
  RemovedItem: removedItemSchema,
  SentenceSlot: sentenceSlotSchema,
  Sentence: sentenceSchema,
  SentenceList: sentenceListSchema,
  AiQuota: aiQuotaSchema,
  AiJob: aiJobSchema,
  AiReview: aiReviewSchema,
  AiChatWord: aiChatWordSchema,
  AiChatTranslate: aiChatTranslateSchema,
  AiChatExplain: aiChatExplainSchema,
  AiChat: aiChatSchema,
};

for (const [id, schema] of Object.entries(namedSchemas)) contractSchemas.add(schema, { id });

//#endregion
