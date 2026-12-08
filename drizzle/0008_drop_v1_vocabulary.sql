-- v2 cut-over (specs/modelo-datos.md): the v1 collections are not migrated.
-- collections and user_collections_saved keep their structure in v2, so they are
-- emptied instead of dropped and recreated; users and api_keys are untouched.
DROP TABLE "collection_words" CASCADE;--> statement-breakpoint
DROP TABLE "meanings" CASCADE;--> statement-breakpoint
DROP TABLE "words" CASCADE;--> statement-breakpoint
DROP TABLE "nouns" CASCADE;--> statement-breakpoint
DROP TABLE "verb_prepositions" CASCADE;--> statement-breakpoint
DROP TABLE "verbs" CASCADE;--> statement-breakpoint
DROP TABLE "prepositions" CASCADE;--> statement-breakpoint
DROP TABLE "adjectives" CASCADE;--> statement-breakpoint
DROP TABLE "conjunctions" CASCADE;--> statement-breakpoint
DROP TYPE "public"."auxiliary";--> statement-breakpoint
DROP TYPE "public"."effects_on_syntax";--> statement-breakpoint
DROP TYPE "public"."fixed_cases";--> statement-breakpoint
DROP TYPE "public"."verb_type";--> statement-breakpoint
DROP TYPE "public"."words_types";--> statement-breakpoint
TRUNCATE TABLE "user_collections_saved", "collections";