CREATE TYPE "public"."auxiliary" AS ENUM('haben', 'sein');--> statement-breakpoint
CREATE TYPE "public"."effects_on_syntax" AS ENUM('position_0', 'position_1', 'position_2');--> statement-breakpoint
CREATE TYPE "public"."fixed_cases" AS ENUM('accusative', 'dative', 'genitive');--> statement-breakpoint
CREATE TYPE "public"."gender" AS ENUM('r', 'e', 's');--> statement-breakpoint
CREATE TYPE "public"."governed_cases" AS ENUM('accusative', 'dative', 'genitive', 'two-way');--> statement-breakpoint
CREATE TYPE "public"."reflexive_cases" AS ENUM('none', 'accusative', 'dative');--> statement-breakpoint
CREATE TYPE "public"."verb_type" AS ENUM('regular', 'irregular', 'modal');--> statement-breakpoint
CREATE TYPE "public"."words_types" AS ENUM('noun', 'verb', 'adjetive', 'adverb', 'preposition', 'prefix', 'pronoun', 'article', 'conjunction', 'phrase', 'unknown');--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"password" varchar(255) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unq_email" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collection_words" (
	"collection_id" uuid NOT NULL,
	"word_id" uuid NOT NULL,
	CONSTRAINT "collection_words_collection_id_word_id_pk" PRIMARY KEY("collection_id","word_id")
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"description" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_collections_saved" (
	"user_id" uuid NOT NULL,
	"collection_id" uuid NOT NULL,
	CONSTRAINT "user_collections_saved_user_id_collection_id_pk" PRIMARY KEY("user_id","collection_id")
);
--> statement-breakpoint
CREATE TABLE "meanings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"word_id" uuid NOT NULL,
	"meaning" varchar(255) NOT NULL,
	"order" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unq_word_meaning" UNIQUE("word_id","meaning")
);
--> statement-breakpoint
CREATE TABLE "words" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"word" varchar(255) NOT NULL,
	"type" "words_types" NOT NULL,
	CONSTRAINT "unq_word_type" UNIQUE("word","type")
);
--> statement-breakpoint
CREATE TABLE "nouns" (
	"id" uuid PRIMARY KEY NOT NULL,
	"gender" "gender" NOT NULL,
	"plural" varchar(255) NOT NULL,
	"is_n_declinison" boolean DEFAULT false
);
--> statement-breakpoint
CREATE TABLE "verb_prepositions" (
	"verb_id" uuid NOT NULL,
	"preposition_id" uuid NOT NULL,
	"fixed_cases" "fixed_cases" NOT NULL,
	"meaning" varchar(255) NOT NULL,
	CONSTRAINT "verb_prepositions_verb_id_preposition_id_fixed_cases_pk" PRIMARY KEY("verb_id","preposition_id","fixed_cases")
);
--> statement-breakpoint
CREATE TABLE "verbs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"type" "verb_type" NOT NULL,
	"isSeparable" boolean DEFAULT false,
	"prefix" varchar(25),
	"present_3sg" varchar(128) NOT NULL,
	"preterite_3sg" varchar(128) NOT NULL,
	"perfect_participle" varchar(128) NOT NULL,
	"auxiliary" "auxiliary" NOT NULL,
	"reflexive" boolean DEFAULT false
);
--> statement-breakpoint
CREATE TABLE "prepositions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"governed_case" "governed_cases" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "adjetives" (
	"id" uuid PRIMARY KEY NOT NULL,
	"comparative" varchar(64) NOT NULL,
	"superlative" varchar(64) NOT NULL,
	"is_irregular" boolean DEFAULT false
);
--> statement-breakpoint
CREATE TABLE "conjuntions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"effect_on_syntax" "effects_on_syntax" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_words" ADD CONSTRAINT "collection_words_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_words" ADD CONSTRAINT "collection_words_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collections" ADD CONSTRAINT "collections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_collections_saved" ADD CONSTRAINT "user_collections_saved_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_collections_saved" ADD CONSTRAINT "user_collections_saved_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meanings" ADD CONSTRAINT "meanings_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nouns" ADD CONSTRAINT "nouns_id_words_id_fk" FOREIGN KEY ("id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verb_prepositions" ADD CONSTRAINT "verb_prepositions_verb_id_words_id_fk" FOREIGN KEY ("verb_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verb_prepositions" ADD CONSTRAINT "verb_prepositions_preposition_id_words_id_fk" FOREIGN KEY ("preposition_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verbs" ADD CONSTRAINT "verbs_id_words_id_fk" FOREIGN KEY ("id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prepositions" ADD CONSTRAINT "prepositions_id_words_id_fk" FOREIGN KEY ("id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjetives" ADD CONSTRAINT "adjetives_id_words_id_fk" FOREIGN KEY ("id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conjuntions" ADD CONSTRAINT "conjuntions_id_words_id_fk" FOREIGN KEY ("id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_user_id" ON "refresh_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_collection_user_maker" ON "collections" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_meaning_word" ON "meanings" USING btree ("word_id");--> statement-breakpoint
CREATE INDEX "idx_search_meaning_trgm" ON "meanings" USING gin ("meaning" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_word_type" ON "words" USING btree ("type");--> statement-breakpoint
CREATE INDEX "idx_search_word_trgm" ON "words" USING gin ("word" gin_trgm_ops);