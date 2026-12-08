CREATE TYPE "public"."ai_job_status" AS ENUM('queued', 'running', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."ai_quota_function" AS ENUM('chat', 'collections', 'rework');--> statement-breakpoint
CREATE TABLE "ai_brake" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"unavailable_until" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_ai_brake_single_row" CHECK ("ai_brake"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "ai_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"function" text NOT NULL,
	"response" jsonb NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_jobs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"status" "ai_job_status" DEFAULT 'queued' NOT NULL,
	"payload" jsonb NOT NULL,
	"result" jsonb,
	"attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"run_after" timestamp with time zone DEFAULT now() NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_usage" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"function" "ai_quota_function" NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ai_usage_user_id_day_function_pk" PRIMARY KEY("user_id","day","function")
);
--> statement-breakpoint
CREATE TABLE "maintenance_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	"summary" jsonb
);
--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_ai_cache_usage" ON "ai_cache" USING btree ("hits","last_used_at");--> statement-breakpoint
CREATE INDEX "idx_ai_jobs_ready" ON "ai_jobs" USING btree ("status","run_after");--> statement-breakpoint
CREATE INDEX "idx_ai_jobs_user" ON "ai_jobs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_ai_usage_day" ON "ai_usage" USING btree ("day");--> statement-breakpoint
CREATE INDEX "idx_maintenance_runs_ran_at" ON "maintenance_runs" USING btree ("ran_at");