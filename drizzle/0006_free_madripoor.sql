ALTER TABLE "words" ALTER COLUMN "type" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."words_types";--> statement-breakpoint
CREATE TYPE "public"."words_types" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'prefix', 'pronoun', 'article', 'conjunction', 'phrase', 'unknown');--> statement-breakpoint
UPDATE "words" SET "type" = 'adjective' WHERE "type" = 'adjetive';--> statement-breakpoint
ALTER TABLE "words" ALTER COLUMN "type" SET DATA TYPE "public"."words_types" USING "type"::"public"."words_types";--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "id" SET DEFAULT uuidv7();--> statement-breakpoint
ALTER TABLE "api_keys" ALTER COLUMN "id" SET DEFAULT uuidv7();--> statement-breakpoint
ALTER TABLE "collections" ALTER COLUMN "id" SET DEFAULT uuidv7();--> statement-breakpoint
ALTER TABLE "meanings" ALTER COLUMN "id" SET DEFAULT uuidv7();--> statement-breakpoint
ALTER TABLE "words" ALTER COLUMN "id" SET DEFAULT uuidv7();