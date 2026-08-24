ALTER TABLE "refresh_tokens" RENAME TO "api_keys";--> statement-breakpoint
ALTER TABLE "api_keys" RENAME COLUMN "token" TO "key";--> statement-breakpoint
ALTER TABLE "api_keys" RENAME CONSTRAINT "refresh_tokens_user_id_users_id_fk" TO "api_keys_user_id_users_id_fk";
