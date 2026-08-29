ALTER TABLE "adjetives" RENAME TO "adjectives";--> statement-breakpoint
ALTER TABLE "conjuntions" RENAME TO "conjunctions";--> statement-breakpoint
ALTER TABLE "nouns" RENAME COLUMN "is_n_declinison" TO "is_n_declension";--> statement-breakpoint
ALTER TABLE "adjectives" RENAME CONSTRAINT "adjetives_pkey" TO "adjectives_pkey";--> statement-breakpoint
ALTER TABLE "adjectives" RENAME CONSTRAINT "adjetives_id_words_id_fk" TO "adjectives_id_words_id_fk";--> statement-breakpoint
ALTER TABLE "conjunctions" RENAME CONSTRAINT "conjuntions_pkey" TO "conjunctions_pkey";--> statement-breakpoint
ALTER TABLE "conjunctions" RENAME CONSTRAINT "conjuntions_id_words_id_fk" TO "conjunctions_id_words_id_fk";
