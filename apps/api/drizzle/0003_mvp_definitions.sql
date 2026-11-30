ALTER TYPE "public"."redemption_status" ADD VALUE 'cancelled';--> statement-breakpoint
ALTER TABLE "merchants" DROP CONSTRAINT "ck_merchants_average_score";--> statement-breakpoint
ALTER TABLE "opening_hours" DROP CONSTRAINT "ck_opening_hours_distinct_times";--> statement-breakpoint
ALTER TABLE "menu_items" DROP CONSTRAINT "ck_menu_items_average_score";--> statement-breakpoint
ALTER TABLE "rewards" DROP CONSTRAINT "ck_rewards_discount_percent";--> statement-breakpoint
ALTER TABLE "rewards" DROP CONSTRAINT "ck_rewards_daily_limit";--> statement-breakpoint
ALTER TABLE "rewards" DROP CONSTRAINT "ck_rewards_discount_has_percent";--> statement-breakpoint
ALTER TABLE "rewards" DROP CONSTRAINT "ck_rewards_item_has_menu_item";--> statement-breakpoint
ALTER TABLE "stamp_programs" DROP CONSTRAINT "ck_stamp_programs_expiration_days";--> statement-breakpoint
ALTER TABLE "visits" DROP CONSTRAINT "ck_visits_staff_not_customer";--> statement-breakpoint
ALTER TABLE "visits" DROP CONSTRAINT "ck_visits_voided_consistency";--> statement-breakpoint
ALTER TABLE "review_flags" DROP CONSTRAINT "ck_review_flags_resolved_consistency";--> statement-breakpoint
ALTER TABLE "reviews" DROP CONSTRAINT "ck_reviews_body_length";--> statement-breakpoint
ALTER TABLE "stamps" DROP CONSTRAINT "fk_stamps_redemption";
--> statement-breakpoint
DROP INDEX "ix_stamps_balance";--> statement-breakpoint
DROP INDEX "ix_reviews_embedding";--> statement-breakpoint
ALTER TABLE "rewards" ALTER COLUMN "menu_item_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "visits" ALTER COLUMN "staff_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "food" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "service" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "ambience" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "cleanliness" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "value_for_money" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "meal_time" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "service_mode" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "would_return" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "terms_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deactivated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "redemptions" ADD COLUMN "stamp_cost" smallint NOT NULL;--> statement-breakpoint
ALTER TABLE "redemptions" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "stamps" ADD COLUMN "voided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "hidden_by" uuid;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "hidden_reason" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD COLUMN "request_hash" text NOT NULL;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "uq_redemptions_id_customer_merchant" UNIQUE("id","customer_id","merchant_id");--> statement-breakpoint
ALTER TABLE "stamps" ADD CONSTRAINT "fk_stamps_redemption_same_customer_merchant" FOREIGN KEY ("redemption_id","customer_id","merchant_id") REFERENCES "public"."redemptions"("id","customer_id","merchant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "fk_reviews_hidden_by" FOREIGN KEY ("hidden_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_redemptions_pending_customer_merchant" ON "redemptions" USING btree ("customer_id","merchant_id") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "ix_stamps_balance" ON "stamps" USING btree ("customer_id","merchant_id","expires_at") WHERE redemption_id IS NULL AND voided_at IS NULL;--> statement-breakpoint
CREATE INDEX "ix_reviews_embedding" ON "reviews" USING hnsw ("embedding" vector_cosine_ops) WHERE status = 'published' AND deleted_at IS NULL;--> statement-breakpoint
ALTER TABLE "merchants" DROP COLUMN "average_score_cache";--> statement-breakpoint
ALTER TABLE "menu_items" DROP COLUMN "average_score_cache";--> statement-breakpoint
ALTER TABLE "rewards" DROP COLUMN "type";--> statement-breakpoint
ALTER TABLE "rewards" DROP COLUMN "discount_percent";--> statement-breakpoint
ALTER TABLE "rewards" DROP COLUMN "daily_limit";--> statement-breakpoint
ALTER TABLE "idempotency_keys" DROP CONSTRAINT "pk_idempotency_keys";
--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "pk_idempotency_keys" PRIMARY KEY("user_id","route","key");--> statement-breakpoint
ALTER TABLE "opening_hours" ADD CONSTRAINT "ck_opening_hours_distinct_times" CHECK (opens_at <> closes_at OR (opens_at = '00:00' AND closes_at = '00:00'));--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "ck_redemptions_stamp_cost" CHECK (stamp_cost > 0);--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "ck_redemptions_cancelled_consistency" CHECK ((status::text = 'cancelled') = (cancelled_at IS NOT NULL));--> statement-breakpoint
ALTER TABLE "stamp_programs" ADD CONSTRAINT "ck_stamp_programs_expiration_days" CHECK (expiration_days BETWEEN 30 AND 365);--> statement-breakpoint
ALTER TABLE "stamps" ADD CONSTRAINT "ck_stamps_voided_not_redeemed" CHECK (NOT (voided_at IS NOT NULL AND redemption_id IS NOT NULL));--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "ck_visits_staff_not_customer" CHECK (staff_id <> customer_id);--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "ck_visits_voided_consistency" CHECK (voided = (voided_at IS NOT NULL AND voided_by IS NOT NULL));--> statement-breakpoint
ALTER TABLE "review_flags" ADD CONSTRAINT "ck_review_flags_resolved_consistency" CHECK ((status = 'open') = (resolved_at IS NULL AND resolved_by IS NULL));--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "ck_reviews_hidden_consistency" CHECK ((status = 'hidden') = (hidden_at IS NOT NULL AND hidden_by IS NOT NULL));--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "ck_reviews_body_length" CHECK (char_length(body) BETWEEN 80 AND 2000);--> statement-breakpoint
DROP TYPE "public"."reward_type";