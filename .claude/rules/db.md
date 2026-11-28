---
paths:
  - "apps/api/src/db/**"
  - "apps/api/drizzle/**"
  - "apps/api/drizzle.config.ts"
---
<!-- Generado desde .agents/rules/db.md con npm run agents:sync. No editar acá. -->

# Base de datos y migraciones

- Idioma (ADR 0009): tablas, columnas, valores de enums, índices y constraints en inglés y snake_case, con los nombres de GLOSSARY.md (`merchants`, `stamps`, `business_date`). Los comentarios del esquema van en español.
- El esquema se cambia en `apps/api/src/db/schema/` y la migración se genera con `drizzle-kit generate`. Nunca edites una migración ya aplicada ni uses `drizzle-kit push` contra Supabase. Generar migraciones requiere confirmación del usuario.
- Por defecto `onDelete: 'restrict'`. Un `cascade` solo para partes que no existen sin su padre, y se justifica en docs/data_model.md.
- Toda columna nueva en una tabla con datos lleva un valor por defecto o es nullable.
- Ubicación con `geometry('location', { type: 'point', mode: 'xy', srid: 4326 })`; para metros, castear a `geography` dentro de `sql`. El cast no usa el índice GIST de `geometry`: la ubicación lleva además un índice GIST de expresión sobre `(location::geography)`, y las consultas en metros (RN-04, cerca tuyo) repiten exactamente esa expresión.
- Embeddings con `vector('embedding', { dimensions: 384 })` e índice HNSW con `vector_cosine_ops`.
- Las reglas que se pueden imponer en la base van en la base: `uq_visits_customer_merchant_business_date` (`UNIQUE (customer_id, merchant_id, business_date)`) en `visits`, `visit_id` único en `reviews` y en `stamps`. Toda constraint lleva nombre explícito.
- `visits.business_date` es una columna común que llena el servicio con `BUSINESS_TZ` (RN-40). No puede ser una columna generada: `AT TIME ZONE` no es inmutable y PostgreSQL la rechaza.
- Precios en centavos enteros (`price_cents`); fechas `timestamptz`; ids UUID.
- El seed es idempotente: vacía y recarga con ids fijos y fechas relativas al momento en que corre.
- Después de cambiar el esquema, actualizá docs/data_model.md en el mismo cambio.
