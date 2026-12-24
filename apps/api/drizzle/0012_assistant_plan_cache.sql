CREATE TABLE "assistant_plan_cache" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"question_normalized" text NOT NULL,
	"embedding" vector(384) NOT NULL,
	"spec" jsonb NOT NULL,
	"prompt_version" text NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_assistant_plan_cache" PRIMARY KEY("id"),
	CONSTRAINT "uq_assistant_plan_cache_question" UNIQUE("question_normalized"),
	CONSTRAINT "ck_assistant_plan_cache_question_length" CHECK (char_length(question_normalized) BETWEEN 1 AND 500),
	CONSTRAINT "ck_assistant_plan_cache_prompt_version_length" CHECK (char_length(prompt_version) BETWEEN 1 AND 64),
	CONSTRAINT "ck_assistant_plan_cache_hits" CHECK (hits >= 0)
);
--> statement-breakpoint
CREATE INDEX "ix_assistant_plan_cache_embedding" ON "assistant_plan_cache" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "ix_assistant_plan_cache_prompt_version" ON "assistant_plan_cache" USING btree ("prompt_version");--> statement-breakpoint
CREATE INDEX "ix_assistant_plan_cache_eviction" ON "assistant_plan_cache" USING btree ("last_used_at","hits");