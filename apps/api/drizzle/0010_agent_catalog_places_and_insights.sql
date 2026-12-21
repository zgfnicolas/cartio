CREATE TABLE "places" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"center" geometry(point) NOT NULL,
	"radius_meters" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_places" PRIMARY KEY("id"),
	CONSTRAINT "uq_places_slug" UNIQUE("slug"),
	CONSTRAINT "ck_places_slug_format" CHECK (slug ~ '^[a-z0-9-]+$'),
	CONSTRAINT "ck_places_name_length" CHECK (char_length(name) BETWEEN 2 AND 80),
	CONSTRAINT "ck_places_radius_meters" CHECK (radius_meters BETWEEN 100 AND 20000)
);
--> statement-breakpoint
CREATE INDEX "ix_places_center" ON "places" USING gist ("center");--> statement-breakpoint
CREATE INDEX "ix_places_center_geography" ON "places" USING gist ((center::geography));--> statement-breakpoint
CREATE INDEX "ix_places_name_trgm" ON "places" USING gin (f_unaccent(lower(name)) gin_trgm_ops);--> statement-breakpoint
-- Funciones y vistas de agregados sin crons para el catálogo completo del agente (#325, RN-15, RN-24, RN-26, RN-30, RN-42).
-- Las funciones reciben `p_redaction_version` para fallar cerrado si sube REDACTION_VERSION sin migración.
CREATE OR REPLACE FUNCTION "merchant_insights_for_redaction"(p_redaction_version integer)
RETURNS TABLE (
  merchant_id uuid,
  published_review_count integer,
  recent_reviews_90d integer,
  food_avg double precision,
  service_avg double precision,
  ambience_avg double precision,
  cleanliness_avg double precision,
  value_for_money_avg double precision,
  would_return_rate double precision,
  review_tag_counts jsonb,
  occasion_counts jsonb,
  meal_time_counts jsonb,
  service_mode_counts jsonb,
  median_spend_per_person_cents integer,
  typical_wait_time text,
  min_price_cents integer,
  median_price_cents integer,
  max_price_cents integer,
  dietary_tag_counts jsonb,
  categories text[],
  active_rewards_count integer,
  cheapest_reward_menu_item_id uuid,
  cheapest_reward_name text,
  cheapest_reward_stamp_cost smallint
)
LANGUAGE sql
STABLE
AS $$
WITH visible_reviews AS (
  SELECT
    r."merchant_id",
    r."created_at",
    r."food",
    r."service",
    r."ambience",
    r."cleanliness",
    r."value_for_money",
    r."would_return",
    r."spend_per_person_cents",
    r."tags",
    r."occasion",
    r."meal_time",
    r."service_mode",
    r."wait_time"
  FROM "reviews" r
  JOIN "merchants" m ON m."id" = r."merchant_id"
  WHERE m."active" = true
    AND r."status" = 'published'
    AND r."deleted_at" IS NULL
    AND r."redaction_version" = p_redaction_version
    AND r."body_redacted" IS NOT NULL
),
review_agg AS (
  SELECT
    vr."merchant_id",
    COUNT(*)::int AS published_review_count,
    COUNT(*) FILTER (WHERE vr."created_at" >= now() - interval '90 days')::int AS recent_reviews_90d,
    ROUND(AVG(vr."food")::numeric, 2)::float8 AS food_avg,
    ROUND(AVG(vr."service")::numeric, 2)::float8 AS service_avg,
    ROUND(AVG(vr."ambience")::numeric, 2)::float8 AS ambience_avg,
    ROUND(AVG(vr."cleanliness")::numeric, 2)::float8 AS cleanliness_avg,
    ROUND(AVG(vr."value_for_money")::numeric, 2)::float8 AS value_for_money_avg,
    ROUND(
      AVG(CASE WHEN vr."would_return" THEN 1.0 ELSE 0.0 END)
        FILTER (WHERE vr."would_return" IS NOT NULL)::numeric,
      4
    )::float8 AS would_return_rate,
    ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY vr."spend_per_person_cents"))::int AS median_spend_per_person_cents
  FROM visible_reviews vr
  GROUP BY vr."merchant_id"
),
review_tag_agg AS (
  SELECT
    t."merchant_id",
    jsonb_object_agg(t."tag", t."cnt") AS review_tag_counts
  FROM (
    SELECT vr."merchant_id", tag, COUNT(*)::int AS cnt
    FROM visible_reviews vr
    CROSS JOIN LATERAL unnest(vr."tags") AS tag
    GROUP BY vr."merchant_id", tag
  ) t
  GROUP BY t."merchant_id"
),
occasion_agg AS (
  SELECT
    t."merchant_id",
    jsonb_object_agg(t."occasion", t."cnt") AS occasion_counts
  FROM (
    SELECT vr."merchant_id", vr."occasion"::text AS occasion, COUNT(*)::int AS cnt
    FROM visible_reviews vr
    WHERE vr."occasion" IS NOT NULL
    GROUP BY vr."merchant_id", vr."occasion"
  ) t
  GROUP BY t."merchant_id"
),
meal_time_agg AS (
  SELECT
    t."merchant_id",
    jsonb_object_agg(t."meal_time", t."cnt") AS meal_time_counts
  FROM (
    SELECT vr."merchant_id", vr."meal_time"::text AS meal_time, COUNT(*)::int AS cnt
    FROM visible_reviews vr
    WHERE vr."meal_time" IS NOT NULL
    GROUP BY vr."merchant_id", vr."meal_time"
  ) t
  GROUP BY t."merchant_id"
),
service_mode_agg AS (
  SELECT
    t."merchant_id",
    jsonb_object_agg(t."service_mode", t."cnt") AS service_mode_counts
  FROM (
    SELECT vr."merchant_id", vr."service_mode"::text AS service_mode, COUNT(*)::int AS cnt
    FROM visible_reviews vr
    WHERE vr."service_mode" IS NOT NULL
    GROUP BY vr."merchant_id", vr."service_mode"
  ) t
  GROUP BY t."merchant_id"
),
wait_time_agg AS (
  SELECT DISTINCT ON (t."merchant_id")
    t."merchant_id",
    t."wait_time" AS typical_wait_time
  FROM (
    SELECT vr."merchant_id", vr."wait_time"::text AS wait_time, COUNT(*)::int AS cnt
    FROM visible_reviews vr
    WHERE vr."wait_time" IS NOT NULL
    GROUP BY vr."merchant_id", vr."wait_time"
  ) t
  ORDER BY t."merchant_id", t."cnt" DESC, t."wait_time" ASC
),
menu_agg AS (
  SELECT
    mi."merchant_id",
    MIN(mi."price_cents")::int AS min_price_cents,
    ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY mi."price_cents"))::int AS median_price_cents,
    MAX(mi."price_cents")::int AS max_price_cents,
    ARRAY_AGG(DISTINCT mc."name" ORDER BY mc."name") AS categories,
    jsonb_build_object(
      'gluten_free', COUNT(*) FILTER (WHERE 'gluten_free' = ANY(mi."tags"))::int,
      'vegan', COUNT(*) FILTER (WHERE 'vegan' = ANY(mi."tags"))::int,
      'vegetarian', COUNT(*) FILTER (WHERE 'vegetarian' = ANY(mi."tags"))::int,
      'spicy', COUNT(*) FILTER (WHERE 'spicy' = ANY(mi."tags"))::int,
      'lactose_free', COUNT(*) FILTER (WHERE 'lactose_free' = ANY(mi."tags"))::int
    ) AS dietary_tag_counts
  FROM "menu_items" mi
  JOIN "menu_categories" mc
    ON mc."id" = mi."category_id"
   AND mc."merchant_id" = mi."merchant_id"
  WHERE mi."archived_at" IS NULL
    AND mi."available" = true
  GROUP BY mi."merchant_id"
),
reward_counts AS (
  SELECT
    rw."merchant_id",
    COUNT(*)::int AS active_rewards_count
  FROM "rewards" rw
  JOIN "menu_items" mi
    ON mi."id" = rw."menu_item_id"
   AND mi."merchant_id" = rw."merchant_id"
  WHERE rw."active" = true
    AND mi."archived_at" IS NULL
  GROUP BY rw."merchant_id"
),
cheapest_reward AS (
  SELECT DISTINCT ON (rw."merchant_id")
    rw."merchant_id",
    rw."menu_item_id" AS cheapest_reward_menu_item_id,
    rw."name" AS cheapest_reward_name,
    rw."stamp_cost" AS cheapest_reward_stamp_cost
  FROM "rewards" rw
  JOIN "menu_items" mi
    ON mi."id" = rw."menu_item_id"
   AND mi."merchant_id" = rw."merchant_id"
  WHERE rw."active" = true
    AND mi."archived_at" IS NULL
  ORDER BY rw."merchant_id", rw."stamp_cost" ASC, rw."created_at" ASC, rw."id" ASC
)
SELECT
  m."id" AS merchant_id,
  COALESCE(ra.published_review_count, 0)::int AS published_review_count,
  COALESCE(ra.recent_reviews_90d, 0)::int AS recent_reviews_90d,
  ra.food_avg,
  ra.service_avg,
  ra.ambience_avg,
  ra.cleanliness_avg,
  ra.value_for_money_avg,
  ra.would_return_rate,
  COALESCE(rta.review_tag_counts, '{}'::jsonb) AS review_tag_counts,
  COALESCE(oa.occasion_counts, '{}'::jsonb) AS occasion_counts,
  COALESCE(mta.meal_time_counts, '{}'::jsonb) AS meal_time_counts,
  COALESCE(sma.service_mode_counts, '{}'::jsonb) AS service_mode_counts,
  ra.median_spend_per_person_cents,
  wta.typical_wait_time,
  ma.min_price_cents,
  ma.median_price_cents,
  ma.max_price_cents,
  COALESCE(
    ma.dietary_tag_counts,
    '{"gluten_free":0,"vegan":0,"vegetarian":0,"spicy":0,"lactose_free":0}'::jsonb
  ) AS dietary_tag_counts,
  COALESCE(ma.categories, '{}'::text[]) AS categories,
  COALESCE(rc.active_rewards_count, 0)::int AS active_rewards_count,
  cr.cheapest_reward_menu_item_id,
  cr.cheapest_reward_name,
  cr.cheapest_reward_stamp_cost
FROM "merchants" m
LEFT JOIN review_agg ra ON ra."merchant_id" = m."id"
LEFT JOIN review_tag_agg rta ON rta."merchant_id" = m."id"
LEFT JOIN occasion_agg oa ON oa."merchant_id" = m."id"
LEFT JOIN meal_time_agg mta ON mta."merchant_id" = m."id"
LEFT JOIN service_mode_agg sma ON sma."merchant_id" = m."id"
LEFT JOIN wait_time_agg wta ON wta."merchant_id" = m."id"
LEFT JOIN menu_agg ma ON ma."merchant_id" = m."id"
LEFT JOIN reward_counts rc ON rc."merchant_id" = m."id"
LEFT JOIN cheapest_reward cr ON cr."merchant_id" = m."id"
WHERE m."active" = true;
$$;--> statement-breakpoint
CREATE OR REPLACE VIEW "merchant_insights" WITH (security_invoker = true) AS
SELECT * FROM "merchant_insights_for_redaction"(1);--> statement-breakpoint
CREATE OR REPLACE FUNCTION "menu_item_insights_for_redaction"(p_redaction_version integer)
RETURNS TABLE (
  menu_item_id uuid,
  merchant_id uuid,
  tags text[],
  available boolean,
  price_cents integer,
  score_sum integer,
  review_count integer,
  adjusted_score double precision,
  recommend_rate double precision,
  recent_comments_redacted text[]
)
LANGUAGE sql
STABLE
AS $$
-- RN-15: C de productos consistente con menu-assistant.repository.ts (score_sum / review_count de menu_items).
WITH item_prior AS (
  SELECT COALESCE(SUM(mi."score_sum")::float8 / NULLIF(SUM(mi."review_count"), 0), 0) AS c
  FROM "menu_items" mi
),
visible_rmi AS (
  SELECT
    rmi."id",
    rmi."menu_item_id",
    rmi."recommends",
    rmi."comment_redacted",
    r."created_at"
  FROM "review_menu_items" rmi
  JOIN "reviews" r
    ON r."id" = rmi."review_id"
   AND r."merchant_id" = rmi."merchant_id"
  WHERE rmi."menu_item_id" IS NOT NULL
    AND r."status" = 'published'
    AND r."deleted_at" IS NULL
    AND r."redaction_version" = p_redaction_version
    AND r."body_redacted" IS NOT NULL
),
recommend_agg AS (
  SELECT
    vr."menu_item_id",
    ROUND(AVG(CASE WHEN vr."recommends" THEN 1.0 ELSE 0.0 END)::numeric, 4)::float8 AS recommend_rate
  FROM visible_rmi vr
  GROUP BY vr."menu_item_id"
),
ranked_comments AS (
  SELECT
    vr."menu_item_id",
    vr."comment_redacted",
    ROW_NUMBER() OVER (PARTITION BY vr."menu_item_id" ORDER BY vr."created_at" DESC, vr."id" ASC) AS rn
  FROM visible_rmi vr
  WHERE vr."comment_redacted" IS NOT NULL
    AND btrim(vr."comment_redacted") <> ''
),
comments_agg AS (
  SELECT
    rc."menu_item_id",
    ARRAY_AGG(rc."comment_redacted" ORDER BY rc."rn") AS recent_comments_redacted
  FROM ranked_comments rc
  WHERE rc."rn" <= 2
  GROUP BY rc."menu_item_id"
)
SELECT
  mi."id" AS menu_item_id,
  mi."merchant_id",
  mi."tags",
  mi."available",
  mi."price_cents",
  mi."score_sum",
  mi."review_count",
  -- RN-15: m = ADJUSTED_SCORE_PRIOR_WEIGHT = 5.
  ((mi."score_sum" + 5::int * ip.c) / (mi."review_count" + 5::int))::float8 AS adjusted_score,
  ra.recommend_rate,
  COALESCE(ca.recent_comments_redacted, '{}'::text[]) AS recent_comments_redacted
FROM "menu_items" mi
JOIN "merchants" m ON m."id" = mi."merchant_id"
CROSS JOIN item_prior ip
LEFT JOIN recommend_agg ra ON ra."menu_item_id" = mi."id"
LEFT JOIN comments_agg ca ON ca."menu_item_id" = mi."id"
WHERE m."active" = true
  AND mi."archived_at" IS NULL;
$$;--> statement-breakpoint
CREATE OR REPLACE VIEW "menu_item_insights" WITH (security_invoker = true) AS
SELECT * FROM "menu_item_insights_for_redaction"(1);