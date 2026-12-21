# Concurrencia y migraciones

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

## Aislamiento
| Nivel | Garantía | En Cartio |
|---|---|---|
| READ COMMITTED (default) | Snapshot por sentencia | Casi todo, combinado con restricciones, `UPDATE` condicionales y locks |
| REPEATABLE READ | Snapshot por transacción; puede fallar con `40001` | Reportes consistentes del panel del comercio |
| SERIALIZABLE | Equivalente a ejecución en serie; aborta con `40001` | Solo para una invariante entre filas que no se pueda bloquear de otra forma |

No subas el nivel por reflejo: elegí el patrón según la anomalía que querés evitar.

## Patrones para las reglas de Cartio
```ts
// RN-03 — token QR de un solo uso: consumo atómico, sin SELECT previo
const [token] = await tx.update(qrTokens)
  .set({ usedAt: sql`now()`, usedBy: actor.userId })
  .where(and(eq(qrTokens.jti, jti), isNull(qrTokens.usedAt), gt(qrTokens.expiresAt, sql`now()`)))
  .returning();
if (!token) throw new ConflictError("El código venció o ya se usó");   // dos escaneos simultáneos: solo uno gana
```
```ts
// RN-02 — una visita por día: lo garantiza el UNIQUE; el repositorio traduce el error
try {
  return await tx.insert(visits).values(row).returning();
} catch (e) {
  if (isUniqueViolation(e, "uq_visits_customer_merchant_business_date")) throw new ConflictError("Ya sumaste un sello hoy en este comercio");
  throw e;
}
// isUniqueViolation: código 23505 y el nombre de la constraint, según el driver
```
```ts
// RN-09 — al entregar un canje, los N sellos que vencen antes, bloqueados para que dos entregas no usen los mismos
const picked = await tx.select({ id: stamps.id }).from(stamps)
  .where(and(eq(stamps.customerId, customerId), eq(stamps.merchantId, merchantId),
             isNull(stamps.redemptionId), gt(stamps.expiresAt, sql`now()`)))    // RN-06: vigentes
  .orderBy(asc(stamps.obtainedAt), asc(stamps.id))                       // orden consistente: evita deadlocks
  .limit(cost)
  .for("update");
if (picked.length < cost) throw new ConflictError("No hay sellos suficientes");
```
- **Concurrencia optimista** (dos personas editando el menú): columna `version` y `UPDATE … WHERE version = $esperada`. Cero filas actualizadas es un conflicto (ver `api-engineering`).
- **Ejecución única de una tarea** (vencer canjes y limpiar tokens): `pg_try_advisory_xact_lock(hashtext('expire-redemptions'))` dentro de la transacción de la tarea.
- **Cola de trabajos en la base** (si hace falta un outbox): `SELECT … FOR UPDATE SKIP LOCKED` + un índice parcial sobre lo pendiente.

## Deadlocks, reintentos y timeouts
- Para prevenir deadlocks: bloqueá las filas siempre en el mismo orden (por fecha e id), mantené las transacciones cortas y poné índices en las FK y en los filtros de los `UPDATE`.
- Ante `40001` (serialización) o `40P01` (deadlock), se reintenta **la transacción completa**, con backoff y jitter y un tope de intentos, solo si es idempotente.
- Timeouts para el rol o la conexión de la API: `statement_timeout`, `lock_timeout`, `idle_in_transaction_session_timeout`.
  - Con el pooler de Supabase en modo transacción, un `SET` de sesión no sirve: usá `SET LOCAL` dentro de la transacción o configurá el rol (`ALTER ROLE … SET …`, que es un cambio de configuración: proponelo).
- Nada de HTTP dentro de la transacción: ni Groq, ni Storage, ni Mailjet.

## Migraciones (drizzle-kit)
1. Proponer el cambio y esperar confirmación (AGENTS.md).
2. Editar el esquema en `apps/api/src/db/schema/`.
3. `drizzle-kit generate` y revisar el SQL según `.agents/rules/migrations.md`.
4. Aplicar en local con `npm run db:migrate`, después `npm run db:seed` y `npm test`.
5. Actualizar `docs/data_model.md` en el mismo cambio.

- Las extensiones y lo que drizzle-kit no genera (`EXCLUDE`, funciones, índices de expresión que no sepa expresar) van en una migración `drizzle-kit generate --custom`.
- Una columna nueva en una tabla con datos lleva un valor por defecto o es nullable (db.md).

### Locks del DDL frecuente
| Operación | Costo | Forma segura |
|---|---|---|
| `ADD COLUMN` nullable o con default constante | Lock breve, sin reescribir | Directa |
| `ADD COLUMN` con default volátil | Reescribe la tabla | Nullable + backfill |
| `ALTER COLUMN TYPE` | Casi siempre reescribe | Columna nueva + backfill + cambio (expand/contract) |
| `SET NOT NULL` | Escanea la tabla con lock exclusivo | `CHECK (c IS NOT NULL) NOT VALID` → `VALIDATE` → `SET NOT NULL` |
| `ADD FOREIGN KEY` | Valida con lock en ambas tablas | `NOT VALID` → `VALIDATE CONSTRAINT` |
| `CREATE INDEX` | Bloquea escrituras | `CONCURRENTLY`, que no corre dentro de una transacción: con el migrador de Drizzle va en un paso aparte |

Con el volumen actual de Cartio, estas precauciones casi no se notan; importan cuando haya datos reales en producción. Para cambios incompatibles, **expand → migrate → contract**:
1. Agregar lo nuevo de forma compatible.
2. Desplegar una API que escriba en los dos lados.
3. Hacer el backfill en lotes.
4. Pasar las lecturas a lo nuevo.
5. Borrar lo viejo en un release posterior.
