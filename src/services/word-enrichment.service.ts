import { aiService } from "./ai.service";
import { wordsService } from "./words.service";
import { WordEnrichmentMapper } from "./word-enrichment.mapper";
import { AppError } from "../lib/appError";
import { db, runInTransaction } from "../lib/client";
import { words as wordsTable, meanings } from "../db/models/words";
import { verbPrepositions } from "../db/models/words_categories/verbs";
import { prepositions } from "../db/models/words_categories/prepositions";
import type { WordInput } from "../validators/ai.validators";

class WordEnrichmentError extends AppError {}

export class WordEnrichmentService {
  async enrichWordOrGetFromDb(input: WordInput) {
    // Step 1: Try to get the word from database
    const existingWords = await wordsService.getWordByExact(input.word);

    const hasExistingWords = Object.values(existingWords).some(
      (bucket) => bucket.length > 0
    );

    if (hasExistingWords) {
      return {
        source: "database" as const,
        words: existingWords,
      };
    }

    // Step 2: AI enrichment and insertion
    const enrichedData = await aiService.enrichWord(input);

    // Step 3: Transform AI response to database format
    const insertData = WordEnrichmentMapper.transformAiResponseToDbFormat(
      enrichedData.entries
    );

    if (insertData.length === 0) {
      throw new WordEnrichmentError(
        "No valid word data could be extracted from AI response"
      );
    }

    // Step 4: Insert into database with verb preposition handling
    const insertedWords = await this.insertWithVerbPrepositions(
      insertData,
      enrichedData.entries
    );

    return {
      source: "ai" as const,
      words: insertedWords,
    };
  }

  private async insertWithVerbPrepositions(
    insertData: any[],
    originalEntries: any[]
  ) {
    return await runInTransaction(async () => {
      // Insert the main word records (raw only; complete data is fetched
      // after verb-preposition junctions are created below)
      const insertedRows = await wordsService.insertRaw(insertData);

      // Handle verb prepositions
      const verbPrepositionMetadata =
        WordEnrichmentMapper.extractVerbPrepositionRules(originalEntries);

      for (const verbPrep of verbPrepositionMetadata) {
        // Find the inserted verb word by exact match
        const insertedVerbWord = await db.query.words.findFirst({
          where: (words, { eq }) =>
            eq(words.word, verbPrep.verbWord.toLowerCase()),
          with: {
            verbs: true,
          },
        });

        if (!insertedVerbWord?.id || !insertedVerbWord?.verbs) continue;

        // For each preposition rule, ensure the preposition exists and create junction entry
        for (const rule of verbPrep.prepositionRules) {
          let prepositionWordId: string | null = null;

          const existingPreposition = await db.query.words.findFirst({
            where: (words, { eq }) => eq(words.word, rule.word.toLowerCase()),
            with: {
              meanings: true,
            },
          });

          if (existingPreposition) {
            prepositionWordId = existingPreposition.id;
            // Check if this meaning already exists for this preposition
            const meaningExists = existingPreposition.meanings.some(
              (m) => m.meaning === rule.realMeaning,
            );
            if (!meaningExists) {
              // Add the new meaning if it doesn't exist
              const maxOrder = Math.max(
                ...existingPreposition.meanings.map((m) => m.order),
                -1,
              );
              await db.insert(meanings).values({
                wordId: existingPreposition.id,
                meaning: rule.realMeaning,
                order: maxOrder + 1,
              });
            }
          } else {
            // If preposition doesn't exist, create it
            const createdPreps = await db
              .insert(wordsTable)
              .values({
                word: rule.word.toLowerCase(),
                type: "preposition",
              })
              .returning();

            if (createdPreps.length > 0) {
              const createdPrep = createdPreps[0]!;

              // Insert the meaning
              await db.insert(meanings).values({
                wordId: createdPrep.id,
                meaning: rule.realMeaning,
                order: 0,
              });

              // Create the preposition category entry, using the
              // preposition's own inherent case (independent of the verb)
              await db.insert(prepositions).values({
                id: createdPrep.id,
                governedCase: rule.governedCase,
              });

              prepositionWordId = createdPrep.id;
            }
          }

          // Create the verb-preposition junction entry
          if (prepositionWordId) {
            await db
              .insert(verbPrepositions)
              .values({
                verbId: insertedVerbWord.id,
                prepositionId: prepositionWordId,
                fixedCase: rule.fixedCase,
                meaning: rule.verbMeaning,
              })
              .onConflictDoNothing(); // Prevent duplicate junction entries
          }
        }
      }

      const insertedIds = insertedRows.map((row) => row.id);
      return await wordsService.getCompleteWordsByIds(insertedIds);
    });
  }
}

export const wordEnrichmentService = new WordEnrichmentService();
