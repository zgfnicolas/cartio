CREATE TABLE "merchant_okr_targets" (
	"merchant_id" uuid NOT NULL,
	"metric_key" text NOT NULL,
	"target_value" double precision NOT NULL,
	"period_kind" text DEFAULT 'monthly' NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_merchant_okr_targets" PRIMARY KEY("merchant_id","metric_key"),
	CONSTRAINT "ck_merchant_okr_targets_metric_key" CHECK (metric_key IN ('visits_total', 'returning_rate_pct', 'average_score', 'review_reply_rate_pct', 'redemption_rate_pct', 'review_conversion_pct')),
	CONSTRAINT "ck_merchant_okr_targets_target_value" CHECK (target_value > 0),
	CONSTRAINT "ck_merchant_okr_targets_period_kind" CHECK (period_kind IN ('monthly', 'quarterly'))
);
--> statement-breakpoint
ALTER TABLE "merchant_okr_targets" ADD CONSTRAINT "fk_merchant_okr_targets_merchant" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_okr_targets" ADD CONSTRAINT "fk_merchant_okr_targets_updated_by" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_redemptions_merchant_delivered" ON "redemptions" USING btree ("merchant_id","delivered_at" DESC NULLS LAST) WHERE status = 'delivered';--> statement-breakpoint
CREATE INDEX "ix_redemptions_merchant_created" ON "redemptions" USING btree ("merchant_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_stamps_merchant_created" ON "stamps" USING btree ("merchant_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_stamps_merchant_expires_active" ON "stamps" USING btree ("merchant_id","expires_at") WHERE redemption_id IS NULL AND voided_at IS NULL;--> statement-breakpoint
CREATE INDEX "ix_visits_merchant_business_date" ON "visits" USING btree ("merchant_id","business_date") WHERE voided = false;--> statement-breakpoint
CREATE INDEX "ix_favorites_merchant_created" ON "favorites" USING btree ("merchant_id","created_at" DESC NULLS LAST);