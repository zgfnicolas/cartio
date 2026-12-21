# Modelado, tipos y constraints

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

## Proceso
Dominio (docs/prd.md, docs/business_rules.md) → modelo conceptual (entidades, cardinalidad, opcionalidad, invariantes) → tablas, PK y FK → tipos → constraints → normalización → consultas reales → índices → esquema de Drizzle. El esquema de Drizzle refleja el modelo; no al revés.

## Relaciones
| Tipo | Implementación | En Cartio |
|---|---|---|
| 1:1 | PK del hijo = FK al padre, o FK + `UNIQUE` | `reviews.visit_id` único (RN-11) |
| 1:N | FK `NOT NULL` en el lado N, con índice si se hace JOIN o se filtra por ella | `visits.merchant_id`, `menuItems.category_id` |
| N:M | Tabla asociativa con PK compuesta + índice en la segunda columna | `merchant_members (user_id, merchant_id)` con su rol |
| Asociativa con atributos | Es una entidad | `review_menu_items` (puntaje por plato) |

Preguntas por relación: ¿A existe sin B? ¿Cuántos de cada lado? ¿Tiene atributos propios? ¿Hay que guardar historial? ¿Qué pasa al desactivar el padre?

## Identidad
- IDs `uuid` (docs/data_model.md). En PG17 no existe `uuidv7()`: o se genera en la app (UUIDv7, ordenado en el tiempo y mejor para los índices) o se usa `gen_random_uuid()` (v4). Con el volumen de Cartio, la diferencia no se nota: lo importante es elegir uno y no mezclar.
- La clave técnica no reemplaza a la de negocio: `id` + `UNIQUE` en el email del usuario o en el código del canje.
- Las secuencias y los UUID tienen huecos o no son correlativos: no sirven para numeración sin huecos.

## Normalización y snapshots
- 3NF para todo lo transaccional.
- **El snapshot no es redundancia**, es otro dato: el valor al momento del hecho. Ejemplos: `reviews.customer_id` y `merchant_id` copiados de la visita para consultar rápido; el costo de la recompensa al pedir un canje si después puede cambiar. Documentá cada copia en data_model.md.
- Agregados cacheados (la puntuación del comercio): documentados, con un solo lugar que los recalcula (el servicio de reseñas) y una forma de reconstruirlos desde cero.

## NULL
- `NOT NULL` por defecto; NULL solo cuando la ausencia es válida en el dominio, con un único significado por columna (`used_at` NULL = token sin usar).
- Si hace falta distinguir "no aplica", "desconocido" y "pendiente", es una columna de estado.

## Tipos
| Dato | Usar | Nota |
|---|---|---|
| Identificador | `uuid` | Nunca `varchar(36)` |
| Texto | `text`; `varchar(n)` solo si n es regla de dominio | El título de la reseña (80) y el texto (mínimo 80) van como `CHECK` sobre `char_length` |
| Dinero | `integer`/`bigint` en centavos | Nunca `real`/`double` ni `money` |
| Instante | `timestamptz` | Se guarda en UTC (RN-40) |
| Día de negocio | `date` calculado en el servicio con `BUSINESS_TZ` | Una columna generada con `AT TIME ZONE` no es inmutable y PostgreSQL la rechaza |
| Estados | Enum de Postgres (`pgEnum`) o `text` + `CHECK` | Agregar valores es fácil; quitarlos, no. Si cambian seguido o tienen metadata, tabla catálogo |
| Puntajes | `smallint` + `CHECK (x BETWEEN 1 AND 5)` | |
| Listas cerradas sin identidad | `text[]` + validación | Las etiquetas de la reseña; nunca arrays de IDs de entidades reales |
| Ubicación | `geometry(Point, 4326)` | `postgis-spatial-engineering` |
| Embeddings | `vector(384)` | `pgvector-retrieval` |
| Semiestructurado | `jsonb` con `CHECK (jsonb_typeof(x) = 'object')` | Solo para atributos variables; nada con FK, unicidad o invariantes |

## Constraints
```ts
// apps/api/src/db/schema/loyalty.ts (forma; seguí lo que ya exista en el esquema)
export const visits = pgTable("visits", {
  id: uuid("id").primaryKey().defaultRandom(),
  customerId: uuid("customer_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  merchantId: uuid("merchant_id").notNull().references(() => merchants.id, { onDelete: "restrict" }),
  businessDate: date("business_date").notNull(),                 // día de negocio (RN-40), lo calcula el servicio
  registeredAt: timestamp("registered_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("uq_visits_customer_merchant_business_date").on(t.customerId, t.merchantId, t.businessDate),   // RN-02
  index("ix_visits_merchant").on(t.merchantId, t.registeredAt),
]);
```
- Constraints con nombre explícito (`pk_`, `fk_`, `uq_`, `ck_`, `ix_`): el nombre aparece en el error y el repositorio lo traduce a un `ConflictError` con la RN correcta.
- Unicidad condicional con un índice único parcial (por ejemplo, un solo canje `pending` por cliente y recompensa): `uniqueIndex(...).on(...).where(sql\`estado = 'pendiente'\`)`.
- Rangos que no se superponen (si aparecen horarios especiales): `EXCLUDE USING gist` con `btree_gist`, en una migración `--custom`.

## Nombres
`snake_case` en la base y camelCase en TS (AGENTS.md), tablas en plural y en español, FK como `<entidad>_id`, instantes `*_at`, booleanos sin prefijo cuando el nombre ya es una afirmación (`active`, `available`). Sin palabras reservadas, tablas genéricas (`data`, `items2`) ni EAV. Semántica no obvia con `COMMENT ON` en la migración y en data_model.md.
