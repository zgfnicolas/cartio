-- Búsqueda del asistente (#275): extensiones y función de texto sin tildes.
-- Las columnas search_tsv y sus índices van en la migración siguiente (0006_search_columns).

CREATE EXTENSION IF NOT EXISTS unaccent;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint

-- `unaccent(text)` es STABLE y PostgreSQL no deja usarla en una columna generada ni en un
-- índice. Esta envoltura es IMMUTABLE. Fija el search_path porque en Supabase las extensiones
-- viven en el esquema `extensions` y en local, en `public`.
CREATE FUNCTION f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  SET search_path = pg_catalog, public, extensions
  AS $$ SELECT unaccent('unaccent'::regdictionary, $1) $$;