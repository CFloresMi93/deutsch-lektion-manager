// AI and storage constants (specs/01-architecture.md, specs/ia-control.md).
// Named values only: change them here, never inline elsewhere.
import type { QUOTA_FUNCTIONS } from "../contract/values";

export type QuotaFunction = (typeof QUOTA_FUNCTIONS)[number];

/** Daily per-user AI quota of each function (reset at Pacific midnight). */
export const DAILY_QUOTAS: Readonly<Record<QuotaFunction, number>> = {
  chat: 100,
  collections: 50,
  rework: 50,
};

/** Time zone whose midnight resets Gemini's free quota and the per-user quotas. */
export const QUOTA_RESET_TIME_ZONE = "America/Los_Angeles";

/** Maximum rows of the global AI cache; maintenance trims the least used above it. */
export const AI_CACHE_MAX_ROWS = 20_000;

/** Free Neon database size. */
export const DB_LIMIT_BYTES = 1024 ** 3;

/** Usage ratio at which sentence generation stops (`isDatabaseNearLimit()`). */
export const DB_GENERATION_STOP_RATIO = 0.7;

/** Sentences per sense and in total (specs/frases.md). */
export const SENTENCES_MIN = 3;
export const SENTENCES_MAX = 6;
export const MAX_SENTENCES = 150_000;
export const SENTENCE_ROTATE_AFTER = 200;

/** Output token cap of the mini chat (specs/minichat.md). */
export const CHAT_MAX_OUTPUT_TOKENS = 500;

/** How long a running job stays locked before another worker may take it. */
export const JOB_LOCK_MS = 5 * 60_000;

/** Delay before the next try of a failed job, by attempts made (1, 2, 3...). */
export const JOB_RETRY_DELAYS_MS = [30_000, 2 * 60_000, 10 * 60_000] as const;

/** Maximum attempts of one job. */
export const JOB_MAX_ATTEMPTS = 3;

/** Maintenance runs at startup when the last run is older than this. */
export const MAINTENANCE_INTERVAL_MS = 24 * 60 * 60_000;

/** Maintenance deletes `ai_usage` rows and finished `ai_jobs` older than this. */
export const MAINTENANCE_RETENTION_MS = 7 * 24 * 60 * 60_000;

/** Lemmas of a collection sent to the expand prompt (the most recent ones; specs/colecciones-ia-ampliar.md). */
export const EXPAND_MAX_LEMMAS = 500;
