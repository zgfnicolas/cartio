CREATE TABLE "search_synonyms" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"term" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_search_synonyms" PRIMARY KEY("id"),
	CONSTRAINT "uq_search_synonyms_term" UNIQUE("term"),
	CONSTRAINT "ck_search_synonyms_term_length" CHECK (char_length(term) BETWEEN 1 AND 80),
	CONSTRAINT "ck_search_synonyms_target_value_length" CHECK (char_length(target_value) BETWEEN 1 AND 80),
	CONSTRAINT "ck_search_synonyms_target_kind" CHECK (target_kind IN ('canonical_term', 'menu_item_tag', 'merchant_type', 'menu_category', 'service', 'payment_method', 'occasion', 'meal_time', 'service_mode', 'wait_time', 'review_tag'))
);
--> statement-breakpoint
CREATE INDEX "ix_search_synonyms_target_kind" ON "search_synonyms" USING btree ("target_kind");