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
  }),
  timestamp: isoDateTime,
  // only with ?verbose=true
  uptimeSeconds: z.number().int().optional(),
  version: z.string().optional(),
});

export const powChallengeSchema = z.strictObject({
  nonce: z.string(),
  difficulty: z.number().int(),
});

//#region words

const wordTypeSchema = z.enum([
  "noun",
  "verb",
  "adjective",
  "adverb",
  "preposition",
  "prefix",
  "pronoun",
  "article",
  "conjunction",
  "unknown",
]);
const governedCaseSchema = z.enum(["accusative", "dative", "genitive", "two-way"]);

/** Fields every complete word shares (words.service buildResponse). */
const baseWordFields = {
  id: z.uuid(),
  word: z.string(),
  // ordered by `meanings.order`
  meanings: z.array(z.string()),
};

/** Word with no category data: adverbs, pronouns, articles, prefixes, unknown. */
export const plainWordSchema = z.strictObject(baseWordFields);

export const nounSchema = z.strictObject({
  ...baseWordFields,
  gender: z.enum(["r", "e", "s"]),
  plural: z.string(),
  isNDeclension: z.boolean().nullable(),
});

export const verbPrepositionSchema = z.strictObject({
  verbId: z.uuid(),
  prepositionId: z.uuid(),
  // the preposition's own word ("mit")
  word: z.string(),
  // absent when the preposition has no `prepositions` category row
  governedCase: governedCaseSchema.optional(),
  fixedCase: z.enum(["accusative", "dative", "genitive"]),
  // meaning of the verb + preposition construction
  meaning: z.string(),
  // the preposition's own most frequent meaning ("con"), if any
  originalMeaning: z.string().nullable(),
});

export const verbSchema = z.strictObject({
  ...baseWordFields,
  verbType: z.enum(["regular", "irregular", "modal"]),
  isSeparable: z.boolean().nullable(),
  prefix: z.string().nullable(),
  present3sg: z.string(),
  preterite3sg: z.string(),
  perfectParticiple: z.string(),
  auxiliary: z.enum(["haben", "sein", "both"]),
  reflexive: z.boolean().nullable(),
  verbPrepositions: z.array(verbPrepositionSchema),
});

export const adjectiveSchema = z.strictObject({
  ...baseWordFields,
  comparative: z.string(),
  superlative: z.string(),
  isIrregular: z.boolean().nullable(),
});

export const prepositionSchema = z.strictObject({
  ...baseWordFields,
  governedCase: governedCaseSchema,
});

export const conjunctionSchema = z.strictObject({
  ...baseWordFields,
  effectOnSyntax: z.enum(["position_0", "position_1", "position_2"]),
});

/**
 * Complete words grouped by type (words.service buildResponse): every key is
 * always present, possibly with an empty list.
 */
export const groupedWordsSchema = z.strictObject({
  nouns: z.array(nounSchema),
  verbs: z.array(verbSchema),
  adjectives: z.array(adjectiveSchema),
  adverbs: z.array(plainWordSchema),
  prepositions: z.array(prepositionSchema),
  conjunctions: z.array(conjunctionSchema),
  pronouns: z.array(plainWordSchema),
  articles: z.array(plainWordSchema),
  prefixes: z.array(plainWordSchema),
  unknown: z.array(plainWordSchema),
});

/** GET /words/search item. */
export const wordSearchResultSchema = z.strictObject({
  id: z.uuid(),
  word: z.string(),
  type: wordTypeSchema,
  // 3 = starts with the query, 1 = contains it
  relevance: z.number().int(),
  meanings: z.array(z.string()),
});

/** POST /words/enrich: words already stored, or just created from the AI. */
export const wordEnrichmentSchema = z.strictObject({
  source: z.enum(["database", "ai"]),
  words: groupedWordsSchema,
});

//#endregion

//#region collections

/** A `collections` table row. */
export const collectionRowSchema = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: isoDateTime,
});

/** A `collection_words` row. */
export const collectionWordRowSchema = z.strictObject({
  collectionId: z.uuid(),
  wordId: z.uuid(),
});

/** One collection with its words (collections.service getById). */
export const collectionDetailSchema = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  words: z.array(plainWordSchema),
  createdAt: isoDateTime,
  // true when the authenticated user created it
  owner: z.boolean(),
});

/** GET /collections item: own collections (owner true) and saved ones (owner false). */
export const collectionSummarySchema = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: isoDateTime,
  collectionWords: z.array(collectionWordRowSchema),
  wordCount: z.number().int(),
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

//#endregion

//#region named schemas

/**
 * Response schemas with a name: the generator moves them to
 * `components.schemas` and points to them with `$ref`, so clients get one
 * named type per shape.
 */
export const contractSchemas = z.registry<{ id: string }>();

const named: Record<string, z.ZodType> = {
  User: userSchema,
  ApiKey: apiKeySchema,
  AuthResult: authResultSchema,
  Status: statusSchema,
  PowChallenge: powChallengeSchema,
  Noun: nounSchema,
  Verb: verbSchema,
  VerbPreposition: verbPrepositionSchema,
  Adjective: adjectiveSchema,
  Preposition: prepositionSchema,
  Conjunction: conjunctionSchema,
  PlainWord: plainWordSchema,
  GroupedWords: groupedWordsSchema,
  WordSearchResult: wordSearchResultSchema,
  WordEnrichment: wordEnrichmentSchema,
  Collection: collectionRowSchema,
  CollectionWord: collectionWordRowSchema,
  CollectionDetail: collectionDetailSchema,
  CollectionSummary: collectionSummarySchema,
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
  CollectionItem: collectionItemSchema,
};

for (const [id, schema] of Object.entries(named)) contractSchemas.add(schema, { id });

//#endregion
