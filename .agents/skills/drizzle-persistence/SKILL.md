---
name: drizzle-persistence
description: Capa de persistencia de la API de Cartio con Drizzle ORM 0.45, drizzle-kit 0.31 y el driver pg (ADR 0003) — versiones fijas sin pasar a la 1.0 RC, un pool por proceso con timeouts y el pooler de Supabase (sin prepared statements con nombre), casing snake_case, esquema por módulo con los tipos de Cartio, relaciones, proyección explícita, relational queries con columns y with, inArray contra N+1, keyset, update condicional y upsert con onConflict, sql template frente a sql.raw, transacciones que pasan tx a los repositorios, errores por SQLSTATE a través de cause (23505, 23503, 40001, 40P01) traducidos a errores de dominio, reintento acotado, mass assignment, migraciones generate/migrate/check sin push, y tests con Testcontainers. Usala siempre que escribas o revises un repositorio, una consulta, una transacción o el cliente de la base, o aparezca un error de Drizzle o de pg, aunque el pedido solo diga "query", "repositorio", "insert", "se duplicó", "deadlock" o "el ORM".
---

# Persistencia con Drizzle en Cartio

Adaptada a Cartio. Mandan `AGENTS.md`, el ADR 0003, `.agents/rules/db.md`, `.agents/rules/migrations.md` y el plan activo en `docs/plans/` (Fase 2 del plan base).

Esta skill cubre **cómo se usa Drizzle**. Las decisiones de la base están en otras skills:
- tablas, constraints, índices, patrones de RN-02, RN-03 y RN-09, locks y migraciones: `postgresql-engineering`;
- dónde vive cada pieza y cómo se pasa `tx`: `layered-architecture`;
- PostGIS: `postgis-spatial-engineering`;
- pgvector: `pgvector-retrieval`.

**Por qué Drizzle y no otro ORM:** tipos nativos para `geometry` y `vector`, y consultas tipadas del mapa y del asistente (ADR 0003). No se reabre sin un ADR nuevo.

**Prioridades:** integridad → seguridad → correctitud → migraciones seguras → observabilidad → rendimiento → simplicidad.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Versiones | `drizzle-orm` 0.45.x, `drizzle-kit` 0.31.x y `pg`, exactas (`save-exact`). La 1.0 está en release candidate: la política de versiones la descarta |
| Dónde | Cliente en `apps/api/src/db/`; esquema en `apps/api/src/db/schema/`; migraciones en `apps/api/drizzle/` |
| Quién lo usa | Solo los `<module>.repository.ts`. Ni servicios ni controladores importan Drizzle (AGENTS.md) |
| Conexión | La API usa el pooler de Supabase en modo transacción; las migraciones usan la conexión directa |
| Nombres | camelCase en TypeScript y snake_case en la base, con `casing: 'snake_case'` en el cliente y en `drizzle.config.ts` |

## 1. Reglas duras
- Un solo pool por proceso, creado en el composition root y cerrado en el apagado. Nunca un cliente por request.
- Pool con `max`, timeout de conexión, `idleTimeoutMillis` y timeouts de sentencia.
- Con el pooler en modo transacción: nada de `.prepare("name")`, ni `SET` de sesión, ni advisory locks de sesión.
- Proyección explícita en lo que se devuelve; nunca la fila entera hacia la API. El repositorio devuelve tipos de dominio o DTOs, no filas de Drizzle a los controladores.
- Escrituras con campos permitidos uno por uno desde el input validado. Nunca `.values(req.body)` ni un spread del body (mass assignment).
- SQL crudo solo con la plantilla `sql\`...\``, que parametriza. `sql.raw()` solo con constantes del código, nunca con datos del usuario (AGENTS.md).
- Los identificadores dinámicos (orden, columna de filtro) salen de un mapa cerrado en el código, nunca del string que manda el cliente.
- Las transacciones las abre el servicio con `db.transaction`. Los repositorios reciben `tx` y no abren otra. Nada de HTTP adentro.
- Los errores de PostgreSQL se traducen en el repositorio, por SQLSTATE y nombre de constraint, a errores de dominio. El mensaje de la base nunca llega al cliente.
- Migraciones: `drizzle-kit generate`, revisión según `migrations.md`, `npm run db:migrate`. Nunca `drizzle-kit push` contra Supabase. Generar o aplicar una migración requiere confirmación.
- Los tests de integración corren contra PostgreSQL real con la imagen de `docker/db`.

## 2. Referencias
| Archivo | Cuándo |
|---|---|
| [references/client-schema-and-queries.md](references/client-schema-and-queries.md) | Cliente y pool, `drizzle.config.ts`, esquema por módulo y tipos de Cartio, relaciones, proyección, relational queries, N+1, keyset, update condicional, upsert, SQL crudo seguro, orden dinámico |
| [references/transactions-errors-and-tests.md](references/transactions-errors-and-tests.md) | Tipos `Db` y `Tx`, transacciones y aislamiento, errores por SQLSTATE y reintento, migraciones, tests con Testcontainers, observabilidad, antipatrones y Definition of Done |
