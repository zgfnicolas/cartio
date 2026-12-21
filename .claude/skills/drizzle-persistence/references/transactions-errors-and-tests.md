# Transacciones, errores, migraciones y tests

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

## Tipos `Db` y `Tx`
```ts
// Ejemplo (no existe en el repo): apps/api/src/db/types.ts
import type { Db } from "./client.js";
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;                 // un repositorio puede recibir cualquiera de los dos
```
Los repositorios reciben `DbOrTx` como primer argumento. Si el servicio abrió una transacción, todo corre en ella; si no, cada consulta va por separado (`layered-architecture`).

## Transacciones
```ts
await deps.db.transaction(async (tx) => {
  // ... repositorios con tx
}, { isolationLevel: "read committed" });    // el default; subirlo solo por una anomalía concreta
```
- Cortas: sin llamadas al proveedor de IA, Storage ni envío de mails adentro. Los efectos externos van después del commit (`system-design`).
- Si el callback lanza, Drizzle hace rollback y el error sube. `tx.rollback()` revierte a propósito lanzando `TransactionRollbackError`.
- `SET LOCAL` (por ejemplo `lock_timeout` para una migración de datos) solo dentro de la transacción: con el pooler en modo transacción, un `SET` suelto no sirve.
- `tx.transaction(...)` anidado crea un savepoint. Casi nunca hace falta en Cartio: si lo usás, que sea a propósito.
- Los niveles de aislamiento y cuándo usarlos están en `postgresql-engineering`.

## Errores por SQLSTATE
Desde la 0.44, Drizzle envuelve los errores de las consultas (`DrizzleQueryError`) y deja el error de `pg` en `cause`. Hay que recorrer la cadena:

```ts
// Ejemplo (no existe en el repo): apps/api/src/db/db-errors.ts
type PgError = { code?: unknown; constraint?: unknown; cause?: unknown };
export type DbErrorInfo = Readonly<{ sqlState: string; constraint?: string }>;

export function dbErrorInfo(e: unknown): DbErrorInfo | null {
  for (let current: unknown = e, turns = 0; current && turns < 5; turns++) {
    const x = current as PgError;
    if (typeof x.code === "string" && /^[0-9A-Z]{5}$/.test(x.code)) {
      return { sqlState: x.code, constraint: typeof x.constraint === "string" ? x.constraint : undefined };
    }
    current = x.cause;
  }
  return null;
}

export const isUniqueViolation = (e: unknown, constraint: string) => {
  const i = dbErrorInfo(e);
  return i?.sqlState === "23505" && i.constraint === constraint;
};
export const isRetryable = (e: unknown) => ["40001", "40P01"].includes(dbErrorInfo(e)?.sqlState ?? "");
```

| SQLSTATE | Qué es | Traducción en el repositorio |
|---|---|---|
| `23505` | Único violado | `ConflictError` con el `reason` según la constraint (`uq_visits_customer_merchant_business_date` → `already_visited_today`, RN-02) |
| `23503` | FK violada | `NotFoundError` si la referencia no existe; `ConflictError` si se borra algo en uso (`restrict`) |
| `23514`, `23502` | CHECK o NOT NULL | Es un bug de validación: la frontera tendría que haberlo rechazado. Sube como error interno y se corrige |
| `40001`, `40P01` | Serialización o deadlock | Reintento de la transacción completa (abajo) |
| `57014`, `55P03` | `statement_timeout` o `lock_timeout` | `UnavailableError` → 503 con `Retry-After` |

- Se traduce por **nombre de constraint**, no por el texto del mensaje.
- El log lleva `sqlState` y `constraint`, nunca los valores de la fila.

## Reintento acotado
```ts
export async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (!isRetryable(e) || i >= attempts) throw e;
      await new Promise((r) => setTimeout(r, 20 * 2 ** i + Math.random() * 20));   // backoff + jitter
    }
  }
}
// Se reintenta la transacción entera, y solo si es idempotente
await withRetry(() => deps.db.transaction(async (tx) => { /* ... */ }));
```

## Migraciones
| Paso | Comando | Nota |
|---|---|---|
| Generar | `drizzle-kit generate` (desde `apps/api`) | Con confirmación. Si pregunta por un rename, respondé en local y revisá el SQL: un rename mal elegido es `DROP` + `ADD` y pierde datos |
| A mano lo que no genera | `drizzle-kit generate --custom` | Extensiones, índices de expresión (`location::geography`), `CONCURRENTLY` |
| Revisar | — | Según `.agents/rules/migrations.md` |
| Aplicar | `npm run db:migrate` | Con confirmación, contra local primero; en producción según `cicd-github-actions` |
| Verificar | `drizzle-kit check` | Consistencia de los snapshots; candidato para el CI |
| Nunca | `drizzle-kit push` contra Supabase | Ni editar ni borrar una migración aplicada |

Expand/contract y los locks del DDL: `postgresql-engineering` › migraciones.

## Tests con Testcontainers
```ts
// Ejemplo (los helpers reales están en apps/api/test/support/); misma imagen que el compose (docker-containers)
import { migrate } from "drizzle-orm/node-postgres/migrator";

export async function prepararBase() {
  const container = await startCartioPostgres();       // GenericContainer desde docker/db
  const db = createDb(container.url);
  await migrate(db, { migrationsFolder: "./drizzle" });      // si una migración no aplica desde cero, falla acá
  return { db, close: async () => { await db.$client.end(); await container.stop(); } };
}
```
- Nunca SQLite ni una base en memoria: no tienen PostGIS, pgvector ni las mismas constraints.
- Entre tests: `TRUNCATE ... RESTART IDENTITY CASCADE` de las tablas tocadas, o una transacción por test que se revierte al final.
- Casos obligatorios:
  - el `23505` de RN-02 traducido al `ConflictError` con su `reason`;
  - RN-11, una reseña por visita;
  - dos consumos simultáneos del mismo token QR con `Promise.all` (RN-03: uno solo gana);
  - dos canjes simultáneos (RN-09);
  - una transacción que falla a la mitad y no deja nada escrito;
  - mass assignment: un campo de más en el input no llega a la base.
- Los tests de servicios usan repositorios falsos; los de repositorios, la base real.

## Observabilidad
- En desarrollo, el logger de Drizzle (`drizzle({ ..., logger: true })`) o `.toSQL()` muestran el SQL generado. En producción no: el log tendría parámetros con datos personales.
- Para una consulta lenta: el SQL de `.toSQL()`, después `EXPLAIN (ANALYZE, BUFFERS)` (`postgresql-engineering`).
- Se loguea la duración de las consultas lentas con el `requestId`, sin los parámetros.

## Antipatrones
- Subir a la 1.0 RC, o mezclar su API (`defineRelations`) con la de la 0.45.
- Un pool por request, o un pool sin timeouts.
- `.prepare("name")` detrás del pooler en modo transacción.
- Drizzle importado fuera de un repositorio; repositorios que abren su propia transacción.
- `.values(req.body)` o spread del body.
- `sql.raw` con datos del usuario; orden o columnas dinámicas sin mapa cerrado.
- `select()` sin proyección en lo que se devuelve; `with` sin límite en listados.
- Una consulta por fila (N+1); `inArray` con lista vacía.
- Read-modify-write en lugar de un update condicional.
- Traducir errores por el texto del mensaje; el mensaje de PostgreSQL en la respuesta.
- Reintentar una transacción no idempotente, o reintentar sin tope.
- HTTP dentro de una transacción.
- `drizzle-kit push` contra Supabase; editar una migración aplicada; aceptar un rename como `DROP` + `ADD`.
- Logger de Drizzle activo en producción.
- Tests contra SQLite o una base mockeada para probar una RN.

## Definition of Done
- Versiones exactas de la 0.45 y la 0.31; un pool con timeouts; `casing` en el cliente y en la config.
- Esquema con nombres de constraint explícitos y tipos de `db.md`; `docs/data_model.md` actualizado.
- Consultas con proyección, sin N+1, con keyset donde la lista crece y orden desde un mapa cerrado.
- Escrituras con campos explícitos; SQL crudo solo con la plantilla.
- Transacciones abiertas en el servicio, cortas y sin HTTP; reintento acotado solo si es idempotente.
- Errores traducidos por SQLSTATE y constraint, con test.
- Migración generada, revisada, confirmada y aplicada en local con seed y tests en verde.
