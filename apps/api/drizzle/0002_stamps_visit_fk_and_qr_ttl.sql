ALTER TABLE "stamps" DROP CONSTRAINT "fk_stamps_visit";
--> statement-breakpoint
ALTER TABLE "stamps" ADD CONSTRAINT "fk_stamps_visit_same_customer_merchant" FOREIGN KEY ("visit_id","customer_id","merchant_id") REFERENCES "public"."visits"("id","customer_id","merchant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_tokens" ADD CONSTRAINT "ck_qr_tokens_max_ttl" CHECK (expires_at <= issued_at + interval '60 seconds');