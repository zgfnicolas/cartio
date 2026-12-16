ALTER TABLE "assistant_queries" ADD COLUMN "kind" text DEFAULT 'reply' NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant_queries" ADD COLUMN "prompt_tokens" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant_queries" ADD COLUMN "completion_tokens" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "ix_assistant_queries_created" ON "assistant_queries" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "assistant_queries" ADD CONSTRAINT "ck_assistant_queries_kind" CHECK (kind IN ('reply', 'abstention', 'clarification'));--> statement-breakpoint
ALTER TABLE "assistant_queries" ADD CONSTRAINT "ck_assistant_queries_tokens" CHECK (prompt_tokens >= 0 AND completion_tokens >= 0);