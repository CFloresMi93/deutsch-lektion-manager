import type { SingleWordEntry } from "../validators/ai.validators";
import { words } from "../db/models/words";
import { nouns } from "../db/models/words_categories/nouns";
import { verbs } from "../db/models/words_categories/verbs";
import { adjetives } from "../db/models/words_categories/adjetives";
import { prepositions } from "../db/models/words_categories/prepositions";
import { conjuntions } from "../db/models/words_categories/conjuntions";

type WordInsert = typeof words.$inferInsert;
type CompleteWordInsert = WordInsert & {
  meanings: string[];
  data:
    | typeof nouns.$inferInsert
    | typeof verbs.$inferInsert
    | typeof adjetives.$inferInsert
    | typeof conjuntions.$inferInsert
    | typeof prepositions.$inferInsert;
};

export class WordEnrichmentMapper {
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
              isNDeclinison: entry.nounData.isNDeclinison,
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
      adjective: "adjetive",
      pronoum: "pronoun",
      // Others remain the same
    };

    return typeMap[aiType] || aiType;
  }
}

export type VerbPrepositionMetadata = ReturnType<
  typeof WordEnrichmentMapper.extractVerbPrepositionRules
>[number];
