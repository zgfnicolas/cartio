ALTER TABLE "merchants" ADD COLUMN "search_tsv" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('spanish', f_unaccent(coalesce(name, ''))), 'A') || setweight(to_tsvector('spanish', f_unaccent(coalesce(description, ''))), 'C')) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN "search_tsv" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('spanish', f_unaccent(coalesce(name, ''))), 'A') || setweight(to_tsvector('spanish', f_unaccent(coalesce(description, ''))), 'C')) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "search_tsv" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('spanish', f_unaccent(coalesce(title, ''))), 'A') || setweight(to_tsvector('spanish', f_unaccent(body)), 'B')) STORED NOT NULL;--> statement-breakpoint
CREATE INDEX "ix_merchants_search" ON "merchants" USING gin ("search_tsv");--> statement-breakpoint
CREATE INDEX "ix_merchants_name_trgm" ON "merchants" USING gin (f_unaccent(lower(name)) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "ix_menu_items_search" ON "menu_items" USING gin ("search_tsv");--> statement-breakpoint
CREATE INDEX "ix_menu_items_name_trgm" ON "menu_items" USING gin (f_unaccent(lower(name)) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "ix_reviews_search" ON "reviews" USING gin ("search_tsv") WHERE status = 'published' AND deleted_at IS NULL;