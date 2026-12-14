ALTER TABLE "merchants" ADD COLUMN "score_sum" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN "score_sum" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "ck_merchants_score_sum" CHECK (score_sum BETWEEN review_count AND review_count * 5);--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "ck_menu_items_score_sum" CHECK (score_sum BETWEEN review_count AND review_count * 5);