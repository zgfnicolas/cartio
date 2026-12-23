ALTER TABLE "assistant_memories" DROP CONSTRAINT "ck_assistant_memories_kind";--> statement-breakpoint
ALTER TABLE "assistant_memories" DROP CONSTRAINT "ck_assistant_memories_key";--> statement-breakpoint
ALTER TABLE "assistant_memories" DROP CONSTRAINT "ck_assistant_memories_value_length";--> statement-breakpoint
DROP INDEX "uq_assistant_memories_active_single";--> statement-breakpoint
DROP INDEX "uq_assistant_memories_active_multi";--> statement-breakpoint
DROP INDEX "uq_assistant_memories_pending";--> statement-breakpoint
ALTER TABLE "assistant_memories" ALTER COLUMN "key" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD COLUMN "embedding" vector(384);--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD COLUMN "importance" smallint;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_assistant_memories_active_single" ON "assistant_memories" USING btree ("customer_id","key") WHERE kind = 'preference' AND status = 'active' AND key IN ('diet', 'budget', 'area', 'occasion_default');--> statement-breakpoint
CREATE UNIQUE INDEX "uq_assistant_memories_active_multi" ON "assistant_memories" USING btree ("customer_id","key","value") WHERE kind = 'preference' AND status = 'active' AND key IN ('avoid', 'likes_type', 'dislikes_type');--> statement-breakpoint
CREATE UNIQUE INDEX "uq_assistant_memories_pending" ON "assistant_memories" USING btree ("customer_id","key","value") WHERE kind = 'preference' AND status = 'pending';--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD CONSTRAINT "ck_assistant_memories_fact_embedding" CHECK ((kind = 'fact') = (embedding IS NOT NULL));--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD CONSTRAINT "ck_assistant_memories_importance" CHECK ((kind = 'fact') = (importance IS NOT NULL) AND (importance IS NULL OR importance BETWEEN 1 AND 3));--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD CONSTRAINT "ck_assistant_memories_kind" CHECK (kind IN ('preference', 'fact'));--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD CONSTRAINT "ck_assistant_memories_key" CHECK ((kind = 'preference') = (key IS NOT NULL) AND (key IS NULL OR key IN ('diet', 'avoid', 'budget', 'area', 'likes_type', 'dislikes_type', 'occasion_default')));--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD CONSTRAINT "ck_assistant_memories_value_length" CHECK (char_length(value) BETWEEN (CASE WHEN kind = 'fact' THEN 8 ELSE 1 END) AND (CASE WHEN kind = 'fact' THEN 160 ELSE 60 END));