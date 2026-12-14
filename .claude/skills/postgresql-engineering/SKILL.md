---
name: postgresql-engineering
description: Modelado relacional y PostgreSQL 17 en Cartio (Supabase en producción, Docker en local, Drizzle) — modelo ER y normalización, PK/FK/UNIQUE/CHECK que hacen cumplir reglas de negocio (RN-02 visita del día, RN-11 reseña por visita), tipos (UUID, centavos, timestamptz, día de negocio RN-40), índices ligados a queries, EXPLAIN, concurrencia sin lost updates (token QR de un solo uso, sellos que vencen antes con FOR UPDATE), migraciones con drizzle-kit y expand/contract, pooler de Supabase, seguridad de la Data API, VACUUM, backups y tests con Testcontainers. Usala siempre que diseñes o cambies una tabla, una columna, un índice o una restricción, escribas una consulta no trivial o una transacción, una query ande lenta, aparezca un error de concurrencia o de migración, o haya que decidir algo de la base, aunque el pedido solo diga "agregá un campo", "esto tarda" o "se duplicó un registro".
---

# PostgreSQL y modelado relacional

Adaptada a Cartio. Mandan `AGENTS.md`, `.agents/rules/db.md`, `.agents/rules/migrations.md`, `docs/data_model.md` y los ADR 0002 y 0003. Datos espaciales: `postgis-spatial-engineering`. Vectores: `pgvector-retrieval`.

**Prioridades:** correctitud → integridad → seguridad → recuperabilidad → mantenibilidad → rendimiento.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Motor | PostgreSQL 17 + PostGIS + pgvector (ADR 0002). Lo que pide PG18 (por ejemplo, `uuidv7()`) queda para cuando se actualice |
| Producción | Supabase (plan gratuito: se pausa tras una semana con poca actividad), conexión por el pooler |
| Local | `docker compose up -d` con la imagen propia de `docker/db/` (skill `docker-containers`) |
| Acceso | Drizzle 0.45; solo los repositorios lo usan (`layered-architecture`) |
| Esquema | `apps/api/src/db/schema/`; migraciones en `apps/api/drizzle/`, generadas con `drizzle-kit generate` |
| Volumen | Chico (decenas de comercios, cientos de reseñas): el riesgo real es la integridad y la concurrencia, no el tamaño |

## 1. Reglas duras
- Crear o modificar una migración requiere confirmación (AGENTS.md). Nunca `drizzle-kit push` contra Supabase ni editar una migración aplicada.
- Toda tabla con PK; toda relación con FK. `onDelete: 'restrict'` por defecto; `cascade` solo para partes que no existen sin su padre, justificado en `docs/data_model.md`.
- Las reglas que la base puede imponer, las impone la base: `UNIQUE (customer_id, merchant_id, business_date)` en `visits` (RN-02), `visit_id` único en `reviews` (RN-11) y en `stamps`. El servicio también valida, pero la base es la que gana ante la concurrencia.
- Unicidad con `UNIQUE`, nunca con "consultar y después insertar".
- Dinero en centavos enteros; instantes en `timestamptz` (UTC); el día de negocio se calcula con `BUSINESS_TZ` (RN-40), nunca con el día UTC.
- Consultas siempre parametrizadas; nunca `sql.raw` con datos del usuario.
- Los `UPDATE` y `DELETE` con un `WHERE` revisado (probalo antes como `SELECT`).
- Transacciones cortas, abiertas en el servicio, sin llamadas externas adentro.
- `EXPLAIN ANALYZE` sobre DML solo dentro de `BEGIN … ROLLBACK`.
- Después de cambiar el esquema, actualizar `docs/data_model.md` en el mismo cambio.

## 2. Antes de diseñar, responder
¿Qué invariante nunca se puede romper (qué RN)? · ¿Cuál es la identidad de la entidad y cuál su clave natural? · ¿Qué cambia junto (frontera de la transacción)? · ¿Quién escribe lo mismo a la vez (la caja y el cliente, dos canjes simultáneos)? · ¿Cuáles son las consultas que usa la pantalla y qué índice necesita cada una? · ¿Qué pasa al desactivar el padre (comercio `active = false`, producto `available = false`)?

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/modeling-and-types.md](references/modeling-and-types.md) | Modelo ER, relaciones, identidad, normalización y snapshots, NULL, tipos, constraints, JSONB, nombres |
| [references/queries-and-indexes.md](references/queries-and-indexes.md) | SQL idiomático (NULL, joins, sargabilidad, keyset, upsert), índices, EXPLAIN y diagnóstico de queries lentas |
| [references/concurrency-and-migrations.md](references/concurrency-and-migrations.md) | Aislamiento, patrones para RN-02, RN-03 y RN-09, deadlocks y reintentos, timeouts, migraciones con drizzle-kit y locks del DDL |
| [references/operations-and-security.md](references/operations-and-security.md) | Supabase (pooler, Data API, roles, pausas), backups, VACUUM, observabilidad, tests, antipatrones, Definition of Done |
