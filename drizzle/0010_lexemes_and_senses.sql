CREATE TYPE "public"."auxiliary" AS ENUM('haben', 'sein');--> statement-breakpoint
CREATE TYPE "public"."noun_number" AS ENUM('both', 'singular', 'plural');--> statement-breakpoint
CREATE TYPE "public"."pos" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'pronoun', 'article', 'expression', 'other');--> statement-breakpoint
CREATE TYPE "public"."prep_case" AS ENUM('accusative', 'dative', 'genitive');--> statement-breakpoint
CREATE TYPE "public"."verb_class" AS ENUM('weak', 'strong', 'mixed', 'modal', 'irregular');--> statement-breakpoint
CREATE TYPE "public"."word_order" AS ENUM('coordinating', 'adverb-v2', 'subordinating');--> statement-breakpoint
CREATE TABLE "adjective_forms" (
	"lexeme_id" uuid PRIMARY KEY NOT NULL,
	"comparative" text,
	"superlative" text,
	"declinable" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collection_items" (
	"collection_id" uuid NOT NULL,
	"sense_id" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_items_collection_id_sense_id_pk" PRIMARY KEY("collection_id","sense_id")
);
--> statement-breakpoint
CREATE TABLE "conjunction_info" (
	"lexeme_id" uuid PRIMARY KEY NOT NULL,
	"word_order" "word_order" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lexemes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"lemma" text NOT NULL,
	"lemma_search" text GENERATED ALWAYS AS (search_key(lemma)) STORED NOT NULL,
	"pos" "pos" NOT NULL,
	"signature" text DEFAULT '' NOT NULL,
	"seeded" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unq_lexeme_lemma_pos_signature" UNIQUE("lemma","pos","signature")
);
--> statement-breakpoint
CREATE TABLE "noun_forms" (
	"lexeme_id" uuid PRIMARY KEY NOT NULL,
	"gender" "gender",
	"plural" text,
	"genitive_singular" text,
	"number" "noun_number" DEFAULT 'both' NOT NULL,
	"n_declension" boolean DEFAULT false NOT NULL,
	CONSTRAINT "chk_noun_gender" CHECK ("noun_forms"."gender" is not null or "noun_forms"."number" = 'plural'),
	CONSTRAINT "chk_noun_plural" CHECK ("noun_forms"."plural" is not null or "noun_forms"."number" = 'singular')
);
--> statement-breakpoint
CREATE TABLE "preposition_info" (
	"lexeme_id" uuid PRIMARY KEY NOT NULL,
	"governed_case" "governed_cases" NOT NULL,
	"contractions" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "senses" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"lexeme_id" uuid NOT NULL,
	"order" smallint DEFAULT 0 NOT NULL,
	"translations" text[] NOT NULL,
	"translations_search" text GENERATED ALWAYS AS (search_keys(translations)) STORED NOT NULL,
	"note" varchar(60),
	"reflexive" "reflexive_cases" DEFAULT 'none' NOT NULL,
	"prep_lexeme_id" uuid,
	"prep_case" "prep_case",
	"aux_override" "auxiliary",
	"example_de" text,
	"example_es" text,
	"owner_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_sense_translations" CHECK (cardinality("senses"."translations") between 1 and 3),
	CONSTRAINT "chk_sense_preposition" CHECK (("senses"."prep_lexeme_id" is null) = ("senses"."prep_case" is null))
);
--> statement-breakpoint
CREATE TABLE "verb_forms" (
	"lexeme_id" uuid PRIMARY KEY NOT NULL,
	"present_2sg" text NOT NULL,
	"present_3sg" text NOT NULL,
	"preterite_3sg" text NOT NULL,
	"participle" text NOT NULL,
	"auxiliary" "auxiliary" NOT NULL,
	"separable_prefix" text,
	"verb_class" "verb_class" NOT NULL,
	CONSTRAINT "chk_verb_forms_not_empty" CHECK ("verb_forms"."present_2sg" <> '' and "verb_forms"."present_3sg" <> '' and "verb_forms"."preterite_3sg" <> '' and "verb_forms"."participle" <> '')
);
--> statement-breakpoint
ALTER TABLE "adjective_forms" ADD CONSTRAINT "adjective_forms_lexeme_id_lexemes_id_fk" FOREIGN KEY ("lexeme_id") REFERENCES "public"."lexemes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_sense_id_senses_id_fk" FOREIGN KEY ("sense_id") REFERENCES "public"."senses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conjunction_info" ADD CONSTRAINT "conjunction_info_lexeme_id_lexemes_id_fk" FOREIGN KEY ("lexeme_id") REFERENCES "public"."lexemes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noun_forms" ADD CONSTRAINT "noun_forms_lexeme_id_lexemes_id_fk" FOREIGN KEY ("lexeme_id") REFERENCES "public"."lexemes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preposition_info" ADD CONSTRAINT "preposition_info_lexeme_id_lexemes_id_fk" FOREIGN KEY ("lexeme_id") REFERENCES "public"."lexemes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "senses" ADD CONSTRAINT "senses_lexeme_id_lexemes_id_fk" FOREIGN KEY ("lexeme_id") REFERENCES "public"."lexemes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "senses" ADD CONSTRAINT "senses_prep_lexeme_id_lexemes_id_fk" FOREIGN KEY ("prep_lexeme_id") REFERENCES "public"."lexemes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "senses" ADD CONSTRAINT "senses_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verb_forms" ADD CONSTRAINT "verb_forms_lexeme_id_lexemes_id_fk" FOREIGN KEY ("lexeme_id") REFERENCES "public"."lexemes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_collection_item_sense" ON "collection_items" USING btree ("sense_id");--> statement-breakpoint
CREATE INDEX "idx_lexeme_lemma_search" ON "lexemes" USING btree ("lemma_search");--> statement-breakpoint
CREATE INDEX "idx_lexeme_lemma_search_trgm" ON "lexemes" USING gin ("lemma_search" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_sense_lexeme" ON "senses" USING btree ("lexeme_id");--> statement-breakpoint
CREATE INDEX "idx_sense_owner" ON "senses" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "idx_sense_translations_search_trgm" ON "senses" USING gin ("translations_search" gin_trgm_ops);