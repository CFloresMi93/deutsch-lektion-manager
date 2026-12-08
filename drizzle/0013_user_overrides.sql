CREATE TABLE "user_overrides" (
	"user_id" uuid NOT NULL,
	"lexeme_id" uuid NOT NULL,
	"patch" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_overrides_user_id_lexeme_id_pk" PRIMARY KEY("user_id","lexeme_id")
);
--> statement-breakpoint
ALTER TABLE "user_overrides" ADD CONSTRAINT "user_overrides_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_overrides" ADD CONSTRAINT "user_overrides_lexeme_id_lexemes_id_fk" FOREIGN KEY ("lexeme_id") REFERENCES "public"."lexemes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_user_overrides_lexeme" ON "user_overrides" USING btree ("lexeme_id");