# Operación, seguridad y tests

## Supabase
- **Conexión de la API por el pooler.** En modo transacción, las conexiones se comparten entre requests:
  - los prepared statements con nombre pueden fallar. Cartio usa `pg` (plan base, Fase 2), que por defecto no les pone nombre: no pases `name` en las consultas;
  - un `SET` de sesión, un advisory lock de sesión o un `LISTEN` no sobreviven entre transacciones.

  Las migraciones van por la conexión directa o por el pooler en modo sesión. Verificá qué cadena usa cada uno (`DATABASE_URL` en `.env.example`).
- **Data API (PostgREST).** Supabase puede exponer por HTTP las tablas del esquema expuesto (por defecto, `public`) a cualquiera que tenga la clave pública del proyecto. Cartio no usa el cliente de Supabase para datos, así que:
  - deshabilitá la Data API para los esquemas de la app, **o**
  - activá RLS sin políticas en todas las tablas (niega todo a esos roles).

  La API se conecta con un rol que no pasa por esas políticas. Es una configuración del proyecto de Supabase: proponela y verificala antes del primer deploy.
- **Pausa del plan gratuito** tras una semana con poca actividad (ADR 0002): reactivarlo antes de una demo.
- **Versiones:** la versión mayor de PostgreSQL de la imagen local (`docker/db/Dockerfile`) tiene que coincidir con la de Supabase. Mirá también las versiones de PostGIS y pgvector en los dos lados (`SELECT extname, extversion FROM pg_extension`).

## Roles y seguridad
- La API no usa un superusuario cuando el proveedor lo permite. Si por las limitaciones del plan usa el rol que da Supabase, que al menos la cadena de conexión no salga del servidor (nunca en `NEXT_PUBLIC_*`, logs ni commits).
- La autorización de Cartio vive en la API (por objeto, en los servicios). RLS es opcional como segunda barrera; si se activa, con `FORCE`, y el contexto se pasa con `set_config(..., true)` por transacción, nunca con `SET` de sesión.
- TLS verificando el certificado (`sslmode=verify-full` o su equivalente en el driver).
- Logs sin sentencias completas con datos personales; `log_statement = 'all'` nunca.

## Backups y recuperación
- Verificá qué backups incluye el plan de Supabase; no lo asumas.
- Para el curso, dos cosas alcanzan:
  - un `pg_dump` antes de cada cambio riesgoso;
  - el seed reproducible (`npm run db:seed`) para recrear los datos de demo.
- Un backup que nunca se restauró no prueba nada: restaurar una vez en local y medir cuánto tarda.

## Mantenimiento (MVCC)
- Los `UPDATE` y `DELETE` dejan tuplas muertas; autovacuum las recicla. **Nunca deshabilitar autovacuum.**
- Lo que frena al VACUUM: transacciones largas, sesiones `idle in transaction` y slots de replicación abandonados.
- `VACUUM FULL` y `REINDEX` no son mantenimiento de rutina: solo con un motivo medido.
- `ANALYZE` después del seed o de cargas grandes.

## Observabilidad
- `pg_stat_statements`: las consultas más caras por tiempo total.
- `pg_stat_activity`: transacciones largas o en espera de locks.
- `pg_stat_user_tables`: tuplas muertas y último autovacuum.
- `pg_stat_user_indexes`: índices sin uso.
- En la API, la duración de cada consulta lenta va al log con el `requestId`, sin los parámetros con datos personales.

## Tests
- Integración contra PostgreSQL real con Testcontainers, usando **la misma imagen** de `docker/db/`. Nunca SQLite ni una base en memoria: no tienen PostGIS, pgvector ni la misma semántica de constraints.
- Las migraciones corren sobre la base de test antes de la suite; si una migración no aplica desde cero, el test falla.
- Tests de constraints: el segundo `INSERT` de la misma visita del día falla con la constraint esperada (RN-02); una segunda reseña para la misma visita también falla (RN-11).
- Tests de concurrencia con dos conexiones y `Promise.all`:
  - dos consumos del mismo token QR → uno solo gana (RN-03);
  - dos entregas de canje → no usan los mismos sellos (RN-09).

## Antipatrones
Diseñar según el ORM · `varchar` para todo · `jsonb` para todo · arrays de IDs como relación · FK sin índice cuando se consulta · índice en cada columna · "la más selectiva primero" · `EXPLAIN` sin `ANALYZE` como medición · `EXPLAIN ANALYZE` de DML sin `ROLLBACK` · floats para dinero · día UTC para RN-02 · "consultar y después insertar" · `OFFSET` profundo · transacción alrededor de HTTP · `SET` de sesión con el pooler en modo transacción · `drizzle-kit push` contra Supabase · editar una migración aplicada · migración sin confirmación · Data API de Supabase abierta con las tablas de la app · cadena de conexión en el front o en un log · autovacuum deshabilitado · tests contra otra base · réplica o seed tomados como backup.

## Definition of Done
**Modelo**
- PK, FK con `onDelete` justificado y nombres explícitos.
- Las RN imponibles en la base (UNIQUE, CHECK) están ahí.
- Tipos correctos: centavos, `timestamptz`, día de negocio del servicio.
- `docs/data_model.md` actualizado.

**Consultas**
- Parametrizadas; cada índice ligado a una consulta; sin N+1; keyset donde la lista crece.
- Plan revisado en las consultas críticas.

**Concurrencia**
- Transacciones cortas en el servicio.
- RN-02, RN-03 y RN-09 protegidas, con test concurrente.
- Timeouts definidos.

**Migraciones**
- Confirmadas, generadas con drizzle-kit, revisadas según migrations.md y aplicadas en local con seed y tests en verde.

**Operación**
- Data API de Supabase cerrada o con RLS.
- Versiones alineadas entre local y Supabase; backup verificado.
