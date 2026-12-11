// Enumerations of specs/api-v2.md that no module owns yet (sentences, AI jobs
// and quotas). The tasks that build those features import them from here for
// their tables and validations, so the contract and the code share one list.

/** `person` of a sentence slot. */
export const PERSONS = ["1sg", "2sg", "3sg", "1pl", "2pl", "3pl", "formal"] as const;

/** `tense` of a verb slot. */
export const TENSES = ["praesens", "praeteritum", "perfekt", "plusquamperfekt", "futur1", "konjunktiv2"] as const;

/** `case` of a nominal slot. */
export const CASES = ["nominative", "accusative", "dative", "genitive"] as const;

export const CLAUSES = ["main", "subordinate"] as const;

export const SLOT_NUMBERS = ["singular", "plural"] as const;

export const DETERMINERS = ["der", "ein", "kein", "mein", "dein", "sein", "ihr", "unser", "euer", "none"] as const;

/** Marker keys of a sentence template (`{S}`, `{V}`...). */
export const NOMINAL_SLOT_KEYS = ["N1", "N2", "N3"] as const;

export const AI_JOB_KINDS = ["collection", "expand"] as const;
export const AI_JOB_STATUSES = ["queued", "running", "done", "failed"] as const;
export const AI_JOB_ERRORS = ["NO_VALID_WORDS", "AI_FAILED"] as const;

/** AI functions with a per-user daily quota (`AiQuota.functions`). */
export const QUOTA_FUNCTIONS = ["chat", "collections", "rework"] as const;
