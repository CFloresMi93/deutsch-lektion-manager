import type { SingleWordEntry } from "../validators/ai.validators";
import { words } from "../db/models/words";
import { nouns } from "../db/models/words_categories/nouns";
import { verbs } from "../db/models/words_categories/verbs";
import { adjectives } from "../db/models/words_categories/adjectives";
import { prepositions } from "../db/models/words_categories/prepositions";
import { conjunctions } from "../db/models/words_categories/conjunctions";

type WordInsert = typeof words.$inferInsert;
type CompleteWordInsert = WordInsert & {
  meanings: string[];
  data:
    | typeof nouns.$inferInsert
    | typeof verbs.$inferInsert
    | typeof adjectives.$inferInsert
    | typeof conjunctions.$inferInsert
    | typeof prepositions.$inferInsert;
};

export class WordEnrichmentMapper {
  /**
   * Defensive cleanup of the AI output before it reaches the database:
   * - prefixes are stored without hyphen ("ver-" -> "ver") so exact lookups match
   * - meanings are trimmed and de-duplicated (unique index on word_id + meaning)
   * - entries sharing the same word + type are merged (unique index on word + type)
   * - entries left without any meaning are dropped
   */
  static normalizeEntries(entries: SingleWordEntry[]): SingleWordEntry[] {
    const byKey = new Map<string, SingleWordEntry>();

    for (const entry of entries) {
      const rawWord = entry.wordData.word.trim();
      const word =
        entry.type === "prefix"
          ? rawWord.replace(/^-+|-+$/g, "").toLowerCase()
          : rawWord;
      if (!word) continue;

      const key = `${word}::${entry.type}`;
      const existing = byKey.get(key);

      if (!existing) {
        byKey.set(key, {
          ...entry,
          wordData: {
            word,
            meanings: this.uniqueMeanings(entry.wordData.meanings),
          },
        });
        continue;
      }

      existing.wordData.meanings = this.uniqueMeanings([
        ...existing.wordData.meanings,
        ...entry.wordData.meanings,
      ]);
      existing.nounData ??= entry.nounData;
      existing.adjectiveData ??= entry.adjectiveData;
      existing.conjunctionData ??= entry.conjunctionData;
      existing.prepositionData ??= entry.prepositionData;
      if (!existing.verbData) {
        existing.verbData = entry.verbData;
      } else if (entry.verbData?.prepositionRules?.length) {
        existing.verbData = {
          ...existing.verbData,
          prepositionRules: [
            ...(existing.verbData.prepositionRules ?? []),
            ...entry.verbData.prepositionRules,
          ],
        };
      }
    }

    return [...byKey.values()].filter((e) => e.wordData.meanings.length > 0);
  }

  private static uniqueMeanings(meanings: string[]): string[] {
    const seen = new Set<string>();
    return meanings
      .map((m) => m.trim())
      .filter((m) => {
        const key = m.toLowerCase();
        if (!m || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  static transformAiResponseToDbFormat(
    entries: SingleWordEntry[]
  ): CompleteWordInsert[] {
    return entries.map((entry) => {
      const baseInsert: WordInsert = {
        word: entry.wordData.word,
        type: this.mapWordType(entry.type) as any,
      };

      const meanings = entry.wordData.meanings;

      let data: any = null;

      switch (entry.type) {
        case "noun":
          if (entry.nounData) {
            data = {
              gender: entry.nounData.gender,
              plural: entry.nounData.plural,
              isNDeclension: entry.nounData.isNDeclension,
            };
          }
          break;

        case "verb":
          if (entry.verbData) {
            data = {
              verbType: entry.verbData.verbType,
              isSeparable: entry.verbData.isSeparable,
              prefix: entry.verbData.prefix,
              present3sg: entry.verbData.present3sg,
              preterite3sg: entry.verbData.preterite3sg,
              perfectParticiple: entry.verbData.perfectParticiple,
              auxiliary: entry.verbData.auxiliary,
              reflexive: entry.verbData.reflexive,
            };
          }
          break;

        case "adjective":
          if (entry.adjectiveData) {
            data = {
              comparative: entry.adjectiveData.comparative,
              superlative: entry.adjectiveData.superlative,
              isIrregular: entry.adjectiveData.isIrregular,
            };
          }
          break;

        case "preposition":
          if (entry.prepositionData) {
            data = {
              governedCase: entry.prepositionData.governedCase,
            };
          }
          break;

        case "conjunction":
          if (entry.conjunctionData) {
            data = {
              effectOnSyntax: entry.conjunctionData.effectOnSyntax,
            };
          }
          break;

        default:
          break;
      }

      return {
        ...baseInsert,
        meanings,
        data,
      } as CompleteWordInsert;
    });
  }

  static extractVerbPrepositionRules(
    entries: SingleWordEntry[]
  ): Array<{
    verbWord: string;
    prepositionRules: Array<{
      word: string;
      governedCase: "accusative" | "dative" | "genitive" | "two-way";
      realMeaning: string;
      verbMeaning: string;
      fixedCase: "accusative" | "dative" | "genitive";
    }>;
  }> {
    const verbPrepositions: Array<{
      verbWord: string;
      prepositionRules: Array<{
        word: string;
        governedCase: "accusative" | "dative" | "genitive" | "two-way";
        realMeaning: string;
        verbMeaning: string;
        fixedCase: "accusative" | "dative" | "genitive";
      }>;
    }> = [];

    entries.forEach((entry) => {
      if (entry.type === "verb" && entry.verbData?.prepositionRules) {
        verbPrepositions.push({
          verbWord: entry.wordData.word,
          prepositionRules: entry.verbData.prepositionRules.map((rule) => ({
            word: rule.word,
            governedCase: rule.governedCase,
            realMeaning: rule.realMeaning,
            verbMeaning: rule.verbMeaning,
            fixedCase: rule.fixedCase,
          })),
        });
      }
    });

    return verbPrepositions;
  }

  private static mapWordType(aiType: string): string {
    const typeMap: Record<string, string> = {
      // AI grammatical type -> DB `words_types` enum value
    };

    return typeMap[aiType] || aiType;
  }
}

export type VerbPrepositionMetadata = ReturnType<
  typeof WordEnrichmentMapper.extractVerbPrepositionRules
>[number];
