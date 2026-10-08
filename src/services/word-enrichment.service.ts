import { aiService } from "./ai.service";
import { wordsService } from "./words.service";
import { WordEnrichmentMapper } from "./word-enrichment.mapper";
import { AppError, HTTP_STATUS } from "../lib/appError";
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

    // Step 3: Clean up the AI output and transform it to database format
    const entries = WordEnrichmentMapper.normalizeEntries(enrichedData.entries);

    // The AI returns no entries when no real German word exists for the input
    if (entries.length === 0) {
      throw new WordEnrichmentError(
        `No German word found for '${input.word}'`,
        HTTP_STATUS.NOT_FOUND,
      );
    }

    const insertData =
      WordEnrichmentMapper.transformAiResponseToDbFormat(entries);

    // Step 4: Insert into database with verb preposition handling
    const insertedWords = await this.insertWithVerbPrepositions(
      insertData,
      entries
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
          where: (words, { eq, and }) =>
            and(
              eq(words.word, verbPrep.verbWord.toLowerCase()),
              eq(words.type, "verb"),
            ),
          with: {
            verbs: true,
          },
        });

        if (!insertedVerbWord?.id || !insertedVerbWord?.verbs) continue;

        // For each preposition rule, ensure the preposition exists and create junction entry
        for (const rule of verbPrep.prepositionRules) {
          let prepositionWordId: string | null = null;
          // The preposition's own meaning (e.g. "mit" -> "con"), exposed
          // as `originalMeaning` in the verbPrepositions response
          const realMeaning = rule.realMeaning.trim().toLowerCase();

          // Filter by type: the same spelling may also exist as another
          // category (e.g. "vor" as adverb), which has no preposition data
          const existingPreposition = await db.query.words.findFirst({
            where: (words, { eq, and }) =>
              and(
                eq(words.word, rule.word.toLowerCase()),
                eq(words.type, "preposition"),
              ),
            with: {
              meanings: true,
            },
          });

          if (existingPreposition) {
            prepositionWordId = existingPreposition.id;

            // Make sure the category row exists so `governedCase` resolves
            await db
              .insert(prepositions)
              .values({
                id: existingPreposition.id,
                governedCase: rule.governedCase,
              })
              .onConflictDoNothing();

            // Check if this meaning already exists for this preposition
            const meaningExists = existingPreposition.meanings.some(
              (m) => m.meaning === realMeaning,
            );
            if (!meaningExists) {
              // Add the new meaning if it doesn't exist
              const maxOrder = Math.max(
                ...existingPreposition.meanings.map((m) => m.order),
                -1,
              );
              await db.insert(meanings).values({
                wordId: existingPreposition.id,
                meaning: realMeaning,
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
                meaning: realMeaning,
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
