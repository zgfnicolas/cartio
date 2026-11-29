CREATE TYPE "public"."meal_time" AS ENUM('breakfast', 'lunch', 'afternoon_snack', 'dinner', 'late_night');--> statement-breakpoint
CREATE TYPE "public"."merchant_role" AS ENUM('owner', 'staff');--> statement-breakpoint
CREATE TYPE "public"."occasion" AS ENUM('solo', 'couple', 'family', 'friends', 'work');--> statement-breakpoint
CREATE TYPE "public"."qr_token_type" AS ENUM('customer', 'merchant');--> statement-breakpoint
CREATE TYPE "public"."redemption_status" AS ENUM('pending', 'delivered', 'expired');--> statement-breakpoint
CREATE TYPE "public"."review_flag_status" AS ENUM('open', 'accepted', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."review_status" AS ENUM('published', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."reward_type" AS ENUM('menu_item', 'add_on', 'discount');--> statement-breakpoint
CREATE TYPE "public"."service_mode" AS ENUM('dine_in', 'takeaway', 'delivery');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('customer', 'admin');--> statement-breakpoint
CREATE TYPE "public"."verification_token_type" AS ENUM('email_verification', 'password_reset');--> statement-breakpoint
CREATE TYPE "public"."visit_method" AS ENUM('customer_shows', 'customer_scans');--> statement-breakpoint
CREATE TYPE "public"."wait_time" AS ENUM('under_10', 'from_10_to_20', 'from_20_to_40', 'over_40');--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"refresh_token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"user_agent" text,
	CONSTRAINT "pk_sessions" PRIMARY KEY("id"),
	CONSTRAINT "uq_sessions_refresh_token_hash" UNIQUE("refresh_token_hash"),
	CONSTRAINT "ck_sessions_expires_after_created" CHECK (expires_at > created_at)
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"name" text NOT NULL,
	"photo_url" text,
	"role" "user_role" DEFAULT 'customer' NOT NULL,
	"email_verified_at" timestamp with time zone,
	"preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_users" PRIMARY KEY("id"),
	CONSTRAINT "ck_users_email_format" CHECK (email = lower(email) AND position('@' IN email) > 1),
	CONSTRAINT "ck_users_name_length" CHECK (char_length(name) BETWEEN 1 AND 80)
);
--> statement-breakpoint
CREATE TABLE "verification_tokens" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "verification_token_type" NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "pk_verification_tokens" PRIMARY KEY("id"),
	CONSTRAINT "uq_verification_tokens_token_hash" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "merchant_members" (
	"user_id" uuid NOT NULL,
	"merchant_id" uuid NOT NULL,
	"role" "merchant_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_merchant_members" PRIMARY KEY("user_id","merchant_id")
);
--> statement-breakpoint
CREATE TABLE "merchant_types" (
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "pk_merchant_types" PRIMARY KEY("slug"),
	CONSTRAINT "uq_merchant_types_name" UNIQUE("name"),
	CONSTRAINT "ck_merchant_types_slug_format" CHECK (slug ~ '^[a-z_]+$')
);
--> statement-breakpoint
CREATE TABLE "merchants" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"type_slug" text NOT NULL,
	"description" text,
	"logo_url" text,
	"cover_url" text,
	"address" text NOT NULL,
	"location" geometry(point) NOT NULL,
	"phone" text,
	"whatsapp" text,
	"social_links" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"payment_methods" text[] DEFAULT '{}'::text[] NOT NULL,
	"services" text[] DEFAULT '{}'::text[] NOT NULL,
	"price_range" smallint NOT NULL,
	"average_score_cache" numeric(3, 2),
	"review_count" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_merchants" PRIMARY KEY("id"),
	CONSTRAINT "uq_merchants_slug" UNIQUE("slug"),
	CONSTRAINT "ck_merchants_name_length" CHECK (char_length(name) BETWEEN 2 AND 80),
	CONSTRAINT "ck_merchants_slug_format" CHECK (slug ~ '^[a-z0-9-]+$'),
	CONSTRAINT "ck_merchants_price_range" CHECK (price_range BETWEEN 1 AND 4),
	CONSTRAINT "ck_merchants_average_score" CHECK (average_score_cache BETWEEN 1 AND 5),
	CONSTRAINT "ck_merchants_review_count" CHECK (review_count >= 0)
);
--> statement-breakpoint
CREATE TABLE "opening_hours" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"merchant_id" uuid NOT NULL,
	"day_of_week" smallint NOT NULL,
	"opens_at" time NOT NULL,
	"closes_at" time NOT NULL,
	CONSTRAINT "pk_opening_hours" PRIMARY KEY("id"),
	CONSTRAINT "ck_opening_hours_day_of_week" CHECK (day_of_week BETWEEN 0 AND 6),
	CONSTRAINT "ck_opening_hours_distinct_times" CHECK (opens_at <> closes_at)
);
--> statement-breakpoint
CREATE TABLE "menu_categories" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"merchant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "pk_menu_categories" PRIMARY KEY("id"),
	CONSTRAINT "uq_menu_categories_merchant_name" UNIQUE("merchant_id","name"),
	CONSTRAINT "uq_menu_categories_id_merchant" UNIQUE("id","merchant_id"),
	CONSTRAINT "ck_menu_categories_name_length" CHECK (char_length(name) BETWEEN 1 AND 60)
);
--> statement-breakpoint
CREATE TABLE "menu_items" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"merchant_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"price_cents" integer NOT NULL,
	"photo_url" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"average_score_cache" numeric(3, 2),
	"review_count" integer DEFAULT 0 NOT NULL,
	"embedding" vector(384),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_menu_items" PRIMARY KEY("id"),
	CONSTRAINT "uq_menu_items_id_merchant" UNIQUE("id","merchant_id"),
	CONSTRAINT "ck_menu_items_name_length" CHECK (char_length(name) BETWEEN 1 AND 80),
	CONSTRAINT "ck_menu_items_price_cents" CHECK (price_cents >= 0),
	CONSTRAINT "ck_menu_items_average_score" CHECK (average_score_cache BETWEEN 1 AND 5),
	CONSTRAINT "ck_menu_items_review_count" CHECK (review_count >= 0)
);
--> statement-breakpoint
CREATE TABLE "qr_tokens" (
	"jti" uuid NOT NULL,
	"type" "qr_token_type" NOT NULL,
	"customer_id" uuid,
	"merchant_id" uuid,
	"issued_by" uuid,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"used_by" uuid,
	CONSTRAINT "pk_qr_tokens" PRIMARY KEY("jti"),
	CONSTRAINT "ck_qr_tokens_expires_after_issued" CHECK (expires_at > issued_at),
	CONSTRAINT "ck_qr_tokens_type_fields" CHECK ((type = 'customer' AND customer_id IS NOT NULL AND merchant_id IS NULL)
        OR (type = 'merchant' AND merchant_id IS NOT NULL AND issued_by IS NOT NULL AND customer_id IS NULL)),
	CONSTRAINT "ck_qr_tokens_used_consistency" CHECK ((used_at IS NULL) = (used_by IS NULL))
);
--> statement-breakpoint
CREATE TABLE "redemptions" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"merchant_id" uuid NOT NULL,
	"reward_id" uuid NOT NULL,
	"code" text NOT NULL,
	"status" "redemption_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone DEFAULT now() + interval '15 minutes' NOT NULL,
	"delivered_by" uuid,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "pk_redemptions" PRIMARY KEY("id"),
	CONSTRAINT "ck_redemptions_code_format" CHECK (code ~ '^[0-9]{6}$'),
	CONSTRAINT "ck_redemptions_delivered_consistency" CHECK ((status = 'delivered') = (delivered_by IS NOT NULL AND delivered_at IS NOT NULL)),
	CONSTRAINT "ck_redemptions_delivered_by_not_customer" CHECK (delivered_by IS NULL OR delivered_by <> customer_id)
);
--> statement-breakpoint
CREATE TABLE "rewards" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"merchant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"type" "reward_type" NOT NULL,
	"stamp_cost" smallint NOT NULL,
	"menu_item_id" uuid,
	"discount_percent" smallint,
	"daily_limit" integer,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_rewards" PRIMARY KEY("id"),
	CONSTRAINT "uq_rewards_id_merchant" UNIQUE("id","merchant_id"),
	CONSTRAINT "ck_rewards_name_length" CHECK (char_length(name) BETWEEN 2 AND 80),
	CONSTRAINT "ck_rewards_stamp_cost" CHECK (stamp_cost BETWEEN 1 AND 50),
	CONSTRAINT "ck_rewards_discount_percent" CHECK (discount_percent BETWEEN 1 AND 100),
	CONSTRAINT "ck_rewards_daily_limit" CHECK (daily_limit > 0),
	CONSTRAINT "ck_rewards_discount_has_percent" CHECK (type <> 'discount' OR discount_percent IS NOT NULL),
	CONSTRAINT "ck_rewards_item_has_menu_item" CHECK (type = 'discount' OR menu_item_id IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "stamp_programs" (
	"merchant_id" uuid NOT NULL,
	"expiration_days" integer DEFAULT 180 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_stamp_programs" PRIMARY KEY("merchant_id"),
	CONSTRAINT "ck_stamp_programs_expiration_days" CHECK (expiration_days > 0)
);
--> statement-breakpoint
CREATE TABLE "stamps" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"merchant_id" uuid NOT NULL,
	"visit_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"redemption_id" uuid,
	CONSTRAINT "pk_stamps" PRIMARY KEY("id"),
	CONSTRAINT "uq_stamps_visit" UNIQUE("visit_id"),
	CONSTRAINT "ck_stamps_expires_after_created" CHECK (expires_at > created_at)
);
--> statement-breakpoint
CREATE TABLE "visits" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"merchant_id" uuid NOT NULL,
	"method" "visit_method" NOT NULL,
	"staff_id" uuid,
	"token_jti" uuid NOT NULL,
	"business_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided" boolean DEFAULT false NOT NULL,
	"voided_by" uuid,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	CONSTRAINT "pk_visits" PRIMARY KEY("id"),
	CONSTRAINT "uq_visits_token_jti" UNIQUE("token_jti"),
	CONSTRAINT "uq_visits_customer_merchant_business_date" UNIQUE("customer_id","merchant_id","business_date"),
	CONSTRAINT "uq_visits_id_customer_merchant" UNIQUE("id","customer_id","merchant_id"),
	CONSTRAINT "ck_visits_staff_not_customer" CHECK (staff_id IS NULL OR staff_id <> customer_id),
	CONSTRAINT "ck_visits_voided_consistency" CHECK (voided = (voided_at IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "review_flags" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" "review_flag_status" DEFAULT 'open' NOT NULL,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_review_flags" PRIMARY KEY("id"),
	CONSTRAINT "uq_review_flags_review_user" UNIQUE("review_id","user_id"),
	CONSTRAINT "ck_review_flags_reason_length" CHECK (char_length(reason) BETWEEN 5 AND 500),
	CONSTRAINT "ck_review_flags_resolved_consistency" CHECK ((status = 'open') = (resolved_at IS NULL))
);
--> statement-breakpoint
CREATE TABLE "review_menu_items" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"merchant_id" uuid NOT NULL,
	"menu_item_id" uuid,
	"custom_name" text,
	"score" smallint NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"comment" text,
	"recommends" boolean NOT NULL,
	"embedding" vector(384),
	CONSTRAINT "pk_review_menu_items" PRIMARY KEY("id"),
	CONSTRAINT "ck_review_menu_items_custom_name_length" CHECK (char_length(custom_name) BETWEEN 2 AND 80),
	CONSTRAINT "ck_review_menu_items_score" CHECK (score BETWEEN 1 AND 5),
	CONSTRAINT "ck_review_menu_items_comment_length" CHECK (char_length(comment) <= 280),
	CONSTRAINT "ck_review_menu_items_item_or_custom" CHECK ((menu_item_id IS NULL) <> (custom_name IS NULL))
);
--> statement-breakpoint
CREATE TABLE "review_photos" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"url" text NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_review_photos" PRIMARY KEY("id"),
	CONSTRAINT "uq_review_photos_review_order" UNIQUE("review_id","sort_order"),
	CONSTRAINT "ck_review_photos_sort_order" CHECK (sort_order BETWEEN 0 AND 2)
);
--> statement-breakpoint
CREATE TABLE "review_replies" (
	"review_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	CONSTRAINT "pk_review_replies" PRIMARY KEY("review_id"),
	CONSTRAINT "ck_review_replies_body_length" CHECK (char_length(body) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"visit_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"merchant_id" uuid NOT NULL,
	"overall" smallint NOT NULL,
	"food" smallint NOT NULL,
	"service" smallint NOT NULL,
	"ambience" smallint NOT NULL,
	"cleanliness" smallint NOT NULL,
	"value_for_money" smallint NOT NULL,
	"meal_time" "meal_time" NOT NULL,
	"service_mode" "service_mode" NOT NULL,
	"occasion" "occasion",
	"spend_per_person_cents" integer,
	"wait_time" "wait_time",
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"title" text,
	"body" text NOT NULL,
	"would_return" boolean NOT NULL,
	"status" "review_status" DEFAULT 'published' NOT NULL,
	"embedding" vector(384),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	CONSTRAINT "pk_reviews" PRIMARY KEY("id"),
	CONSTRAINT "uq_reviews_visit" UNIQUE("visit_id"),
	CONSTRAINT "uq_reviews_id_merchant" UNIQUE("id","merchant_id"),
	CONSTRAINT "ck_reviews_scores" CHECK (overall BETWEEN 1 AND 5 AND food BETWEEN 1 AND 5 AND service BETWEEN 1 AND 5
        AND ambience BETWEEN 1 AND 5 AND cleanliness BETWEEN 1 AND 5 AND value_for_money BETWEEN 1 AND 5),
	CONSTRAINT "ck_reviews_spend_per_person" CHECK (spend_per_person_cents >= 0),
	CONSTRAINT "ck_reviews_title_length" CHECK (char_length(title) <= 80),
	CONSTRAINT "ck_reviews_body_length" CHECK (char_length(body) >= 80)
);
--> statement-breakpoint
CREATE TABLE "assistant_queries" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"question" text NOT NULL,
	"tools_used" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"answer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_assistant_queries" PRIMARY KEY("id"),
	CONSTRAINT "ck_assistant_queries_question_length" CHECK (char_length(question) BETWEEN 1 AND 500)
);
--> statement-breakpoint
CREATE TABLE "favorites" (
	"customer_id" uuid NOT NULL,
	"merchant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_favorites" PRIMARY KEY("customer_id","merchant_id")
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"route" text NOT NULL,
	"http_status" smallint NOT NULL,
	"response" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_idempotency_keys" PRIMARY KEY("user_id","key"),
	CONSTRAINT "ck_idempotency_keys_key_length" CHECK (char_length(key) BETWEEN 8 AND 100)
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "fk_sessions_user" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_tokens" ADD CONSTRAINT "fk_verification_tokens_user" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_members" ADD CONSTRAINT "fk_merchant_members_user" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_members" ADD CONSTRAINT "fk_merchant_members_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "fk_merchants_type" FOREIGN KEY ("type_slug") REFERENCES "public"."merchant_types"("slug") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_hours" ADD CONSTRAINT "fk_opening_hours_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_categories" ADD CONSTRAINT "fk_menu_categories_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "fk_menu_items_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "fk_menu_items_category_same_merchant" FOREIGN KEY ("category_id","merchant_id") REFERENCES "public"."menu_categories"("id","merchant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_tokens" ADD CONSTRAINT "fk_qr_tokens_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_tokens" ADD CONSTRAINT "fk_qr_tokens_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_tokens" ADD CONSTRAINT "fk_qr_tokens_issued_by" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_tokens" ADD CONSTRAINT "fk_qr_tokens_used_by" FOREIGN KEY ("used_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "fk_redemptions_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "fk_redemptions_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "fk_redemptions_reward_same_merchant" FOREIGN KEY ("reward_id","merchant_id") REFERENCES "public"."rewards"("id","merchant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "fk_redemptions_delivered_by" FOREIGN KEY ("delivered_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "fk_rewards_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "fk_rewards_menu_item_same_merchant" FOREIGN KEY ("menu_item_id","merchant_id") REFERENCES "public"."menu_items"("id","merchant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stamp_programs" ADD CONSTRAINT "fk_stamp_programs_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stamps" ADD CONSTRAINT "fk_stamps_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stamps" ADD CONSTRAINT "fk_stamps_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stamps" ADD CONSTRAINT "fk_stamps_visit" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stamps" ADD CONSTRAINT "fk_stamps_redemption" FOREIGN KEY ("redemption_id") REFERENCES "public"."redemptions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "fk_visits_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "fk_visits_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "fk_visits_staff" FOREIGN KEY ("staff_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "fk_visits_qr_token" FOREIGN KEY ("token_jti") REFERENCES "public"."qr_tokens"("jti") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "fk_visits_voided_by" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_flags" ADD CONSTRAINT "fk_review_flags_review" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_flags" ADD CONSTRAINT "fk_review_flags_user" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_flags" ADD CONSTRAINT "fk_review_flags_resolved_by" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_menu_items" ADD CONSTRAINT "fk_review_menu_items_review" FOREIGN KEY ("review_id","merchant_id") REFERENCES "public"."reviews"("id","merchant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_menu_items" ADD CONSTRAINT "fk_review_menu_items_menu_item_same_merchant" FOREIGN KEY ("menu_item_id","merchant_id") REFERENCES "public"."menu_items"("id","merchant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_photos" ADD CONSTRAINT "fk_review_photos_review" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_replies" ADD CONSTRAINT "fk_review_replies_review" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_replies" ADD CONSTRAINT "fk_review_replies_user" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "fk_reviews_visit_same_customer_merchant" FOREIGN KEY ("visit_id","customer_id","merchant_id") REFERENCES "public"."visits"("id","customer_id","merchant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_queries" ADD CONSTRAINT "fk_assistant_queries_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "fk_favorites_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "fk_favorites_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "fk_idempotency_keys_user" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_sessions_user" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ix_sessions_family" ON "sessions" USING btree ("family_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_users_email" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "ix_verification_tokens_user_type" ON "verification_tokens" USING btree ("user_id","type");--> statement-breakpoint
CREATE INDEX "ix_merchant_members_merchant" ON "merchant_members" USING btree ("merchant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_merchant_members_one_owner" ON "merchant_members" USING btree ("merchant_id") WHERE role = 'owner';--> statement-breakpoint
CREATE INDEX "ix_merchants_location" ON "merchants" USING gist ("location");--> statement-breakpoint
CREATE INDEX "ix_merchants_location_geography" ON "merchants" USING gist ((location::geography));--> statement-breakpoint
CREATE INDEX "ix_merchants_type_active" ON "merchants" USING btree ("type_slug") WHERE active;--> statement-breakpoint
CREATE INDEX "ix_opening_hours_merchant_day" ON "opening_hours" USING btree ("merchant_id","day_of_week");--> statement-breakpoint
CREATE INDEX "ix_menu_items_merchant_category_order" ON "menu_items" USING btree ("merchant_id","category_id","sort_order");--> statement-breakpoint
CREATE INDEX "ix_menu_items_embedding" ON "menu_items" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "ix_qr_tokens_unused_expires" ON "qr_tokens" USING btree ("expires_at") WHERE used_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_redemptions_pending_code" ON "redemptions" USING btree ("merchant_id","code") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "ix_redemptions_customer_created" ON "redemptions" USING btree ("customer_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_rewards_merchant_active" ON "rewards" USING btree ("merchant_id") WHERE active;--> statement-breakpoint
CREATE INDEX "ix_stamps_balance" ON "stamps" USING btree ("customer_id","merchant_id","expires_at") WHERE redemption_id IS NULL;--> statement-breakpoint
CREATE INDEX "ix_stamps_redemption" ON "stamps" USING btree ("redemption_id") WHERE redemption_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "ix_visits_merchant_created" ON "visits" USING btree ("merchant_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_visits_customer_created" ON "visits" USING btree ("customer_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_review_flags_open_created" ON "review_flags" USING btree ("created_at") WHERE status = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_review_menu_items_review_menu_item" ON "review_menu_items" USING btree ("review_id","menu_item_id") WHERE menu_item_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "ix_review_menu_items_menu_item" ON "review_menu_items" USING btree ("menu_item_id") WHERE menu_item_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "ix_review_menu_items_embedding" ON "review_menu_items" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "ix_reviews_merchant_published_created" ON "reviews" USING btree ("merchant_id","created_at" DESC NULLS LAST) WHERE status = 'published';--> statement-breakpoint
CREATE INDEX "ix_reviews_customer" ON "reviews" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "ix_reviews_embedding" ON "reviews" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "ix_assistant_queries_customer_created" ON "assistant_queries" USING btree ("customer_id","created_at" DESC NULLS LAST);