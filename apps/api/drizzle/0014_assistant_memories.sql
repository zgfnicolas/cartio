CREATE TABLE "assistant_memories" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"kind" text DEFAULT 'preference' NOT NULL,
	"key" text NOT NULL,
	"value" text NOT NULL,
	"polarity" text DEFAULT 'positive' NOT NULL,
	"source" text NOT NULL,
	"status" text NOT NULL,
	"confidence" double precision DEFAULT 1 NOT NULL,
	"seen_count" integer DEFAULT 1 NOT NULL,
	"last_seen_day" date NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_assistant_memories" PRIMARY KEY("id"),
	CONSTRAINT "ck_assistant_memories_kind" CHECK (kind IN ('preference')),
	CONSTRAINT "ck_assistant_memories_key" CHECK (key IN ('diet', 'avoid', 'budget', 'area', 'likes_type', 'dislikes_type', 'occasion_default')),
	CONSTRAINT "ck_assistant_memories_value_length" CHECK (char_length(value) BETWEEN 1 AND 60),
	CONSTRAINT "ck_assistant_memories_polarity" CHECK (polarity IN ('positive', 'negative')),
	CONSTRAINT "ck_assistant_memories_source" CHECK (source IN ('explicit', 'inferred')),
	CONSTRAINT "ck_assistant_memories_status" CHECK (status IN ('active', 'pending')),
	CONSTRAINT "ck_assistant_memories_confidence" CHECK (confidence BETWEEN 0 AND 1),
	CONSTRAINT "ck_assistant_memories_seen_count" CHECK (seen_count >= 1),
	CONSTRAINT "ck_assistant_memories_expires" CHECK (expires_at > created_at),
	CONSTRAINT "ck_assistant_memories_pending_inferred" CHECK (status = 'active' OR source = 'inferred')
);
--> statement-breakpoint
CREATE TABLE "assistant_memory_settings" (
	"customer_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"consented_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_assistant_memory_settings" PRIMARY KEY("customer_id"),
	CONSTRAINT "ck_assistant_memory_settings_consent" CHECK (NOT enabled OR consented_at IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD CONSTRAINT "fk_assistant_memories_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_memory_settings" ADD CONSTRAINT "fk_assistant_memory_settings_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_assistant_memories_active_single" ON "assistant_memories" USING btree ("customer_id","key") WHERE status = 'active' AND key IN ('diet', 'budget', 'area', 'occasion_default');--> statement-breakpoint
CREATE UNIQUE INDEX "uq_assistant_memories_active_multi" ON "assistant_memories" USING btree ("customer_id","key","value") WHERE status = 'active' AND key IN ('avoid', 'likes_type', 'dislikes_type');--> statement-breakpoint
CREATE UNIQUE INDEX "uq_assistant_memories_pending" ON "assistant_memories" USING btree ("customer_id","key","value") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "ix_assistant_memories_customer_status" ON "assistant_memories" USING btree ("customer_id","status");--> statement-breakpoint
CREATE INDEX "ix_assistant_memories_customer_expires" ON "assistant_memories" USING btree ("customer_id","expires_at");