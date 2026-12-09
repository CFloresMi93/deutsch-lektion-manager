CREATE TABLE "sentence_senses" (
	"sentence_id" uuid NOT NULL,
	"sense_id" uuid NOT NULL,
	CONSTRAINT "sentence_senses_sentence_id_sense_id_pk" PRIMARY KEY("sentence_id","sense_id")
);
--> statement-breakpoint
CREATE TABLE "sentences" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"de" text NOT NULL,
	"es" text NOT NULL,
	"template" text NOT NULL,
	"slots" jsonb NOT NULL,
	"accepted" text[] NOT NULL,
	"served_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_sentence_accepted" CHECK (cardinality("sentences"."accepted") between 1 and 4)
);
--> statement-breakpoint
ALTER TABLE "sentence_senses" ADD CONSTRAINT "sentence_senses_sentence_id_sentences_id_fk" FOREIGN KEY ("sentence_id") REFERENCES "public"."sentences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sentence_senses" ADD CONSTRAINT "sentence_senses_sense_id_senses_id_fk" FOREIGN KEY ("sense_id") REFERENCES "public"."senses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_sentence_senses_sense" ON "sentence_senses" USING btree ("sense_id");