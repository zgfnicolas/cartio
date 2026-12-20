ALTER TABLE "review_menu_items" ADD COLUMN "custom_name_redacted" text;--> statement-breakpoint
ALTER TABLE "review_menu_items" ADD COLUMN "comment_redacted" text;--> statement-breakpoint
ALTER TABLE "review_replies" ADD COLUMN "body_redacted" text;--> statement-breakpoint
ALTER TABLE "review_replies" ADD COLUMN "redaction_version" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "title_redacted" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "body_redacted" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "redaction_version" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
-- La búsqueda por palabras del asistente sale solo del texto anonimizado (RN-42, #322). Una columna
-- generada no se puede alterar: se borra y se vuelve a crear después de las columnas de las que depende.
-- Borrarla también borra el índice GIN, que se recrea igual que en la migración 0006.
ALTER TABLE "reviews" DROP COLUMN "search_tsv";--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "search_tsv" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('spanish', f_unaccent(coalesce(title_redacted, ''))), 'A') || setweight(to_tsvector('spanish', f_unaccent(coalesce(body_redacted, ''))), 'B')) STORED NOT NULL;--> statement-breakpoint
CREATE INDEX "ix_reviews_search" ON "reviews" USING gin ("search_tsv") WHERE status = 'published' AND deleted_at IS NULL;
