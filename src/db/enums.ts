import { pgEnum } from "drizzle-orm/pg-core";
import { AI_JOB_STATUSES, QUOTA_FUNCTIONS } from "../contract/values";
import {
  AUXILIARIES,
  GENDERS,
  GOVERNED_CASES,
  NOUN_NUMBERS,
  POS_VALUES,
  PREPOSITION_CASES,
  REFLEXIVES,
  VERB_CLASSES,
  WORD_ORDERS,
} from "../ai/validate/lexeme";

// Value lists come from the lexeme validation (single source for the API, the
// validation and the database). gender, reflexive_cases and governed_cases keep
// their v1 names and values, so the v2 cut-over reuses them.
export const pos = pgEnum("pos", POS_VALUES);
export const genders = pgEnum("gender", GENDERS);
export const nounNumbers = pgEnum("noun_number", NOUN_NUMBERS);
export const auxiliaries = pgEnum("auxiliary", AUXILIARIES);
export const verbClasses = pgEnum("verb_class", VERB_CLASSES);
export const reflexiveCases = pgEnum("reflexive_cases", REFLEXIVES);
export const governedCases = pgEnum("governed_cases", GOVERNED_CASES);
export const prepositionCases = pgEnum("prep_case", PREPOSITION_CASES);
export const wordOrders = pgEnum("word_order", WORD_ORDERS);

// AI control (specs/ia-control.md): values shared with the contract
export const aiQuotaFunctions = pgEnum("ai_quota_function", QUOTA_FUNCTIONS);
export const aiJobStatuses = pgEnum("ai_job_status", AI_JOB_STATUSES);
