import { pgEnum } from "drizzle-orm/pg-core";

export const wordsTypes = pgEnum('words_types', ['noun', 'verb', 'adjective', 'adverb', 'preposition', 'prefix', 'pronoun', 'article', 'conjunction', 'phrase', 'unknown'])
export const genders = pgEnum('gender', ['r', 'e', 's'])
export const verbType = pgEnum('verb_type', ['regular', 'irregular', 'modal'])
export const auxiliaries = pgEnum('auxiliary', ['haben', 'sein', "both"])
export const reflexiveCases = pgEnum('reflexive_cases', ['none', 'accusative', 'dative'])
export const governedCases = pgEnum('governed_cases', ['accusative', 'dative', 'genitive', 'two-way'])
export const effectsOnSyntax = pgEnum('effects_on_syntax', ["position_0", "position_1", "position_2"])
export const fixedCases = pgEnum("fixed_cases", ['accusative', 'dative', 'genitive'])