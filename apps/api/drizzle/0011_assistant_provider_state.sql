CREATE TABLE "assistant_provider_state" (
	"provider_key" text NOT NULL,
	"paused_until" timestamp with time zone,
	"pause_reason" text,
	"tokens_used_today" integer DEFAULT 0 NOT NULL,
	"usage_day" date NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_assistant_provider_state" PRIMARY KEY("provider_key"),
	CONSTRAINT "ck_assistant_provider_state_key_length" CHECK (char_length(provider_key) BETWEEN 3 AND 160),
	CONSTRAINT "ck_assistant_provider_state_tokens" CHECK (tokens_used_today >= 0),
	CONSTRAINT "ck_assistant_provider_state_pause_reason" CHECK (pause_reason IS NULL OR pause_reason IN ('rate_limit_minute', 'rate_limit_daily', 'transient'))
);
