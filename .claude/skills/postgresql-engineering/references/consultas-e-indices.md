# Consultas, índices y planes

## SQL que hay que tener presente
- **Orden lógico:** FROM/JOIN → WHERE → GROUP BY → HAVING → SELECT (incluidas las window functions) → DISTINCT → ORDER BY → LIMIT. Por eso un alias del SELECT no se usa en el WHERE, y una window function se filtra envolviéndola en una subconsulta.
- **NULL:**
  - `x = NULL` nunca es verdadero: usá `IS NULL`;
  - `NOT IN (subquery)` con un NULL devuelve cero filas: usá `NOT EXISTS`;
  - `COUNT(col)`, `SUM` y `AVG` ignoran NULL.
- **LEFT JOIN:** filtrar la tabla derecha en el WHERE lo convierte en INNER; el filtro va en el ON.
- **`DISTINCT` para tapar duplicados** casi siempre esconde un JOIN mal hecho (fan-out).
- **Sargabilidad** (que el filtro pueda usar un índice):
  - nada de funciones sobre la columna indexada;
  - rangos semiabiertos para fechas (`registrada_en >= $1 AND registrada_en < $2`);
  - `LIKE '%x%'` no usa B-tree (ver búsqueda de texto en `pgvector-retrieval`).
- **Top-N por grupo:** `DISTINCT ON` o `LATERAL ... LIMIT n` (por ejemplo, la última reseña de cada comercio).
- **Window functions** para rankings, deduplicación y `LAG`/`LEAD`.
- **`RETURNING`** en `INSERT`, `UPDATE` y `DELETE`: evita un viaje extra y una carrera.
- **Upsert:** `INSERT … ON CONFLICT (clave) DO UPDATE/NOTHING`; nunca "SELECT y si no existe INSERT".
- **Columnas explícitas** en producción: Drizzle ya proyecta las columnas del `select({ … })`.

### Paginación keyset
```ts
// Reseñas de un comercio, de a 20, más nuevas primero
await tx.select(columnasPublicas).from(resenas)
  .where(and(
    eq(resenas.comercioId, comercioId),
    eq(resenas.estado, "publicada"),
    cursor ? sql`(${resenas.creadaEn}, ${resenas.id}) < (${cursor.creadaEn}, ${cursor.id})` : undefined,
  ))
  .orderBy(desc(resenas.creadaEn), desc(resenas.id))
  .limit(21);
// índice: (comercio_id, creada_en DESC, id DESC)
```
`OFFSET` solo para listas chicas del admin. Siempre una columna única (`id`) al final del orden.

### N+1
Una consulta por cada fila de otra (el menú de cada comercio del listado) se resuelve con un JOIN, un `inArray` en lote o con el `with` de las relational queries de Drizzle.

## Índices
| Método | Para |
|---|---|
| B-tree | `=`, rangos, `ORDER BY`, prefijo `LIKE 'abc%'` |
| GIN | `jsonb`, arrays (`etiquetas`), `tsvector`, `pg_trgm` |
| GiST | Geometrías (`postgis-spatial-engineering`), rangos, `EXCLUDE` |
| HNSW | Vectores (`pgvector-retrieval`) |
| BRIN | Tablas enormes y append-only. Hoy no aplica en Cartio |

- **Cada índice responde a una consulta concreta.** Anotá cuál en el esquema o en data_model.md.
- **Orden en los compuestos:** primero las columnas de igualdad, después la de orden, al final la de rango. "La más selectiva primero" es un mito.
- **FK:** PostgreSQL no crea índices en las FK. Crealos cuando hay JOIN, filtro o validación del padre.
- **N:M:** índice en la segunda columna de la PK (`miembros_comercio (comercio_id)`).
- **Índice parcial** para subconjuntos chicos y estables: canjes `WHERE estado = 'pendiente'`, tokens `WHERE usado_en IS NULL`.
- **Índice de expresión:** la consulta tiene que usar exactamente la misma expresión (`lower(email)`, `(ubicacion::geography)`).
- Sin índices duplicados ni sin uso: `pg_stat_user_indexes.idx_scan = 0`, mirado después de un tiempo con tráfico real.

## EXPLAIN y diagnóstico
```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT …;          -- con parámetros reales
BEGIN; EXPLAIN (ANALYZE) UPDATE …; ROLLBACK;  -- DML: ANALYZE lo ejecuta de verdad
```
Para ver el SQL que genera Drizzle, `.toSQL()` o el logger de Drizzle en desarrollo.

Checklist ante una consulta lenta, en orden:
1. ¿Cuántas filas devuelve en realidad y cuál es el objetivo de latencia?
2. Plan real: ¿filas estimadas ≈ filas reales? Si no, `ANALYZE` (sobre todo después del seed o de cargas grandes).
3. Con pocas filas, un `Seq Scan` es correcto: no lo "arregles".
4. ¿Falta un índice, o el orden no coincide con WHERE y ORDER BY?
5. ¿Hay una función sobre la columna, o un cast que no coincide con el índice?
6. ¿Sort o hash que van a disco?
7. ¿Hay locks en espera (`pg_stat_activity.wait_event_type = 'Lock'`)?
8. ¿Es un N+1 desde la API?
9. En producción, ¿la latencia es la base o es Supabase despertando o el pooler?

Las CTE se inlinean si se usan una vez; `MATERIALIZED` solo con el plan en la mano.
