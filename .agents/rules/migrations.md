---
trigger: glob
globs: "apps/api/drizzle/**"
description: "Revisión de las migraciones generadas por Drizzle antes de aplicarlas."
---

# Migraciones (Drizzle)

Complementa a db.md, que fija cómo se cambia el esquema. Esta regla es para la migración generada.

undefined- Crear, editar o aplicar una migración requiere confirmación explícita del usuario, antes de correr `drizzle-kit generate` o `npm run db:migrate`. Al pedirla, explicá qué cambia, contra qué base, si se puede revertir y el comando exacto.
- La migración se genera desde el esquema con `drizzle-kit generate`; nunca se escribe a mano. Lo que Drizzle no puede generar (extensiones, funciones, datos) va en una migración `--custom`.
- Revisá el SQL generado antes de aplicarlo y avisá si contiene:
  - `DROP TABLE`, `DROP COLUMN` o un cambio de tipo que pierda datos;
  - un `DROP` de los índices o restricciones que sostienen reglas de negocio: `uq_visits_customer_merchant_business_date` en `visits` (RN-02), `visit_id` en `reviews` (RN-11) y en `stamps`, o cualquier `CHECK` vigente;
  - un `ON DELETE CASCADE` que docs/data_model.md no justifique;
  - una columna `NOT NULL` sin valor por defecto en una tabla con datos.
- El `.sql` y los archivos de `meta/` (snapshot y journal) van juntos en el mismo commit. Nunca se editan ni se borran migraciones ya aplicadas.
- Nunca `drizzle-kit push` contra Supabase.
- Después de aplicarla en local, corré `npm run db:seed` y `npm test` para confirmar que el seed y los tests de integración siguen pasando.
