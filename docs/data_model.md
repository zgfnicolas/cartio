# Modelo de datos

La fuente de verdad del esquema son las migraciones de `apps/api/drizzle/`, generadas desde `apps/api/src/db/schema/`. Este documento explica lo que las migraciones no dicen: el significado de cada tabla, sus restricciones y qué pasa al borrar.

Describe el modelo del MVP. Las migraciones `0003_mvp_definitions` y `0004_score_sum` (#12) llevaron al esquema las definiciones de la revisión del MVP (#10).

Convenciones:
- tablas, columnas, valores de enums y constraints en inglés (ADR 0009), con el nombre que fija [GLOSSARY.md](../GLOSSARY.md);
- snake_case en la base y camelCase en TypeScript con `casing: 'snake_case'`;
- identificadores UUID; fechas `timestamptz` en UTC; precios en centavos enteros (`*_cents`).

## Diagrama ER

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : tiene
  USERS ||--o{ VERIFICATION_TOKENS : tiene
  USERS ||--o{ MERCHANT_MEMBERS : "es miembro"
  MERCHANTS ||--o{ MERCHANT_MEMBERS : tiene
  MERCHANT_TYPES ||--o{ MERCHANTS : clasifica
  MERCHANTS ||--o{ OPENING_HOURS : tiene
  MERCHANTS ||--o{ MENU_CATEGORIES : tiene
  MENU_CATEGORIES ||--o{ MENU_ITEMS : agrupa
  MERCHANTS ||--|| STAMP_PROGRAMS : configura
  MERCHANTS ||--o{ REWARDS : ofrece
  MENU_ITEMS ||--o{ REWARDS : "se regala en"
  MERCHANTS ||--o{ QR_TOKENS : emite
  USERS ||--o{ QR_TOKENS : "muestra (cliente)"
  QR_TOKENS ||--o| VISITS : prueba
  USERS ||--o{ VISITS : "hace (cliente)"
  MERCHANTS ||--o{ VISITS : recibe
  VISITS ||--|| STAMPS : genera
  USERS ||--o{ REDEMPTIONS : pide
  MERCHANTS ||--o{ REDEMPTIONS : entrega
  REWARDS ||--o{ REDEMPTIONS : "se canjea en"
  REDEMPTIONS ||--o{ STAMPS : consume
  VISITS ||--o| REVIEWS : "se reseña en"
  MERCHANTS ||--o{ REVIEWS : recibe
  REVIEWS ||--o{ REVIEW_MENU_ITEMS : detalla
  MENU_ITEMS ||--o{ REVIEW_MENU_ITEMS : "es reseñado en"
  REVIEWS ||--o{ REVIEW_PHOTOS : tiene
  REVIEWS ||--o| REVIEW_REPLIES : recibe
  REVIEWS ||--o{ REVIEW_FLAGS : recibe
  USERS ||--o{ FAVORITES : marca
  MERCHANTS ||--o{ FAVORITES : "es favorito en"
  USERS ||--o{ ASSISTANT_QUERIES : hace
  USERS ||--o{ IDEMPOTENCY_KEYS : guarda
```

- **`STAMP_PROGRAMS` 1 a 1:** la base solo exige que cada programa tenga su comercio. Que cada comercio tenga su programa lo garantiza el alta (RN-20), en la misma transacción.
- **`VISITS` → `STAMPS` 1 a 1:** la base solo exige que cada sello tenga su visita. Que cada visita tenga su sello lo garantiza el servicio.

## Tablas

| Tabla | Término del glosario | Para qué |
|---|---|---|
| `users` | Usuario | Cuentas: email, hash de contraseña, nombre, rol global (`customer` o `admin`), email verificado, términos aceptados y baja |
| `sessions` | Sesión | Una fila por refresh hasheado. Las rotaciones de un login comparten familia y vencimiento absoluto. El cierre de sesión, la reutilización y el cierre desde Mis sesiones (HU-30) revocan esa familia. `user_agent` guarda el `User-Agent` del login o de la renovación, recortado a 512 caracteres. |
| `verification_tokens` | — | Tokens hasheados de un solo uso. El tipo `email_verification` se usa para verificar el email en el registro y en la bienvenida del dueño (24 h). El tipo `password_reset` se usa para recuperar la contraseña (1 h). |
| `merchant_types` | Tipo de comercio | Lista cerrada: restaurante, cafetería, heladería, comida rápida, panadería |
| `merchants` | Comercio | Perfil, ubicación (`geometry(Point, 4326)`), contacto, servicios, medios de pago, rango de precio, puntuación cacheada y estado activo |
| `opening_hours` | Horario | Franjas de apertura por día de la semana (RN-41) |
| `merchant_okr_targets` | Meta OKR | Metas personalizadas del dueño para evaluar KPIs del comercio |
| `merchant_members` | Miembro del comercio | Quién es dueño (`owner`) o empleado (`staff`) de cada comercio |
| `menu_categories`, `menu_items` | Categoría del menú, Producto | El menú; los productos llevan `embedding vector(384)` |
| `stamp_programs` | Programa de sellos | Vencimiento de los sellos de cada comercio (RN-06) |
| `rewards` | Recompensa | Producto que se regala y su costo en sellos (RN-26) |
| `qr_tokens` | Token QR | Tokens del QR del cliente y del QR del comercio, de un solo uso |
| `visits` | Visita | La prueba de compra: habilita el sello y la reseña |
| `stamps` | Sello | Una fila por sello, con vencimiento, anulación y el canje que lo consumió |
| `redemptions` | Canje | Pedidos de recompensa, su costo y su estado |
| `reviews`, `review_menu_items`, `review_photos`, `review_replies` | Reseña, Foto de reseña, Respuesta a reseña | Reseñas verificadas y su detalle |
| `review_flags` | Denuncia | Cola de moderación (RN-16) |
| `favorites` | Favorito | Comercios marcados por el cliente |
| `places` | Lugar | Zonas y puntos de referencia curados con su centro y radio para búsquedas por ubicación del asistente (`#325`) |
| `assistant_queries` | Consulta al asistente | Registro de uso para RN-31; las consultas completas se purgan al siguiente pedido cuando superan 30 días |
| `assistant_provider_state` | — | Estado de pausas y consumo diario de tokens por entrada (`<provider>:<model>`) de la cadena de proveedores de IA (`RN-44`, `#324`) |
| `assistant_plan_cache` | — | Caché semántico de especificaciones validadas del asistente sobre preguntas anonimizadas (`RN-45`, `#326`) |
| `assistant_memory_settings` | Consentimiento de memoria | Una fila por cliente que decidió sobre la memoria del asistente: si está activada y desde cuándo (`RN-43`, `#327`) |
| `assistant_memories` | Memoria del asistente | Preferencias del cliente con claves cerradas, activas o pendientes de confirmación (`RN-43`, `#327`) |
| `search_synonyms` | Sinónimo de búsqueda | Diccionario curado de modismos y alias para normalización determinista de consultas (`#331`) |
| `idempotency_keys` | — | Respuesta guardada de `POST /merchants/:merchantId/visits`, `POST /merchants/:merchantId/visits/scan`, `POST /me/redemptions` y `POST /merchants/:merchantId/redemptions/deliver` por `Idempotency-Key`: un reintento devuelve la misma respuesta |

El esquema completo, columna por columna, está en `apps/api/src/db/schema/` (un archivo por área: `auth`, `merchants`, `menu`, `loyalty`, `reviews`, `misc`, más las vistas de solo lectura en `agent-catalog-views.ts`). Abajo va el diccionario de las tablas centrales y de lo que el código no explica solo.

## Convenciones del esquema

- **Nombres de constraints e índices:** `pk_<tabla>`, `fk_<tabla>_<qué>`, `uq_<tabla>_<columnas>`, `ck_<tabla>_<regla>`, `ix_<tabla>_<columnas>`. El repositorio traduce los errores de la base por ese nombre.
- **"Del mismo comercio" lo impone la base, con FKs compuestas sobre `(id, merchant_id)`:**
  - la categoría de un producto (`fk_menu_items_category_same_merchant`);
  - el producto de una recompensa;
  - la recompensa de un canje;
  - el plato de una reseña.
  - La reseña y el sello usan además `(visit_id, customer_id, merchant_id)`, para que la visita sea de ese cliente en ese comercio (RN-10 en `fk_reviews_visit_same_customer_merchant`, RN-01 en `fk_stamps_visit_same_customer_merchant`).
  - El sello también se ata a su canje con `(redemption_id, customer_id, merchant_id)`.
- **Extensiones:** la migración `0000_enable_extensions` habilita `postgis` y `vector` antes del esquema, y `0005_search_extensions` (#275) suma `unaccent` y `pg_trgm` y la función `f_unaccent(text)`. Son migraciones `--custom`, porque Drizzle no genera extensiones ni funciones. `f_unaccent` envuelve `unaccent` como `IMMUTABLE` (la original es `STABLE` y no entra en una columna generada ni en un índice) y fija `search_path = public, extensions`, porque en Supabase las extensiones viven en el esquema `extensions` y en local, en `public`.
- **PostGIS:** en local corre la 3.7, y Supabase ofrece la 3.3. Solo se usan funciones disponibles en la 3.3: `ST_DWithin`, el operador KNN `<->`, `&&` y el cast a `geography`.
- **Tokens QR:**
  - `ck_qr_tokens_max_ttl` impide guardar un token que viva más de 60 s (RN-03).
  - El uso único lo garantiza el servicio con un `UPDATE ... WHERE used_at IS NULL` atómico, más `uq_visits_token_jti`.
  - El servicio valida que el tipo del token coincida con el método de la visita, y que el token sea de ese cliente o de ese comercio.
  - Los tokens vencidos sin usar se purgan.
- **Plato reseñado:** `review_menu_items.score` y `.comment` son el puntaje y el comentario de un plato dentro de una reseña. No son el puntaje ajustado (`adjustedScore`) ni la reseña en sí, que el glosario pide no llamar `score` ni `comment`.
- **Ubicación:** `merchants.location` lleva dos índices GIST:
  - uno sobre `location`, para las consultas en grados (`&&` del mapa);
  - otro de expresión sobre `(location::geography)`, para las consultas en metros (RN-04, cerca tuyo).
- **Embeddings:**
  - Índice HNSW `vector_cosine_ops` en `menu_items`, `reviews` y `review_menu_items`. El de `reviews` es parcial, sobre las publicadas y no borradas.
  - Los índices de `menu_items` y `review_menu_items` no filtran estados. Por eso las búsquedas del asistente (RN-30):
    - sobre `review_menu_items`, se unen a `reviews` con `status = 'published' AND deleted_at IS NULL`;
    - sobre `menu_items`, filtran `archived_at IS NULL` y el comercio activo.
  - Una consulta sobre `reviews` repite el mismo predicado del índice parcial, para que lo use y no devuelva filas excluidas.
  - El embedding se recalcula cuando cambia el texto: alta y edición de reseñas y de productos.
- **Búsqueda por palabras del asistente (#275):**
  - `menu_items`, `merchants` y `reviews` llevan una columna generada `search_tsv` (`tsvector`, `GENERATED ALWAYS AS … STORED`, nunca se escribe desde la API): `to_tsvector('spanish', f_unaccent(…))` con el nombre (peso A) y la descripción (C) en platos y comercios, y el título (A) y el cuerpo (B) anonimizados en reseñas (`title_redacted` y `body_redacted`, RN-42). Sin tildes ni mayúsculas, y con el stemmer en español: "milanesas" y "Milanésa" dan el mismo lexema. Las `tags` quedan afuera: son slugs en inglés y siguen en el embedding.
  - Índices GIN sobre `search_tsv` (`ix_menu_items_search`, `ix_merchants_search` y `ix_reviews_search`, este último parcial como el de embeddings: publicadas y no borradas) y GIN de trigramas sobre `f_unaccent(lower(name))` (`ix_menu_items_name_trgm`, `ix_merchants_name_trgm`) para los errores de ortografía. El buscador público de comercios (`#396`) reutiliza `merchants.search_tsv` (`ix_merchants_search`) y `ix_merchants_name_trgm`, además de coincidencia parcial sin tildes sobre `name` y `address`.
  - `menu_categories` también lleva `search_tsv` (`to_tsvector('spanish', f_unaccent(name))`, #276), con su GIN (`ix_menu_categories_search`) y su índice de trigramas (`ix_menu_categories_name_trgm`): un plato se encuentra además por el nombre de su categoría ("hamburgesa" → "Hamburguesas"). Una coincidencia en el nombre del plato pesa más que una en la categoría.
  - Si cambia la expresión de `search_tsv`, una columna generada no se recalcula sola: se hace con una migración que crea la columna nueva, copia y borra la vieja (expand/contract).
  - La migración 0009 (#322) hizo una excepción: como `reviews` es chica, borra y recrea `search_tsv` y su índice en una sola migración en lugar de expand/contract, y bloquea la tabla unos segundos.
  - Los índices de trigramas existen, pero el filtro por `word_similarity(...) >= umbral` no los usa; con el catálogo actual no importa. Si crece, hay que pasar al operador `<%` con `pg_trgm.word_similarity_threshold` fijado en la transacción.
- **Tipos de comercio:** `merchant_types.slug` va en inglés (`restaurant`, `cafe`, `ice_cream_shop`, `fast_food`, `bakery`); `name` es el texto en español que se muestra.
- **Puntuación cacheada (RN-14):** `score_sum` + `review_count` guardan siempre la suma y la cantidad de reseñas publicadas. La **Puntuación** es `score_sum / review_count`. "Nuevo" (menos de 3) se decide al mostrar. El **Puntaje ajustado** de RN-15 se calcula al consultar. Lo mantiene el servicio en la misma transacción que cambia la reseña.
- **Auditoría:** el MVP no tiene tabla de auditoría. Las acciones de admin, dueño y caja quedan como eventos de log con nombre estable (`docs/sad.md`).

## Listas cerradas

Se definen una sola vez como enums de Zod en `packages/shared`. En la base se guardan como `text[]` con estos valores en inglés.

| Columna | Valores (código → texto) |
|---|---|
| `menu_items.tags` (se puede filtrar) | `gluten_free` sin TACC · `vegan` vegano · `vegetarian` vegetariano · `spicy` picante · `lactose_free` sin lactosa |
| `reviews.tags` | `friendly_staff` buena atención · `fast` rápido · `generous_portions` porciones abundantes · `good_value` buen precio · `nice_ambience` lindo ambiente · `family_friendly` ideal para ir en familia · `work_friendly` apto para trabajar |
| `merchants.services` | `takeaway` para llevar · `delivery` · `wifi` · `outdoor_seating` mesas afuera · `accessible` accesible · `parking` estacionamiento |
| `merchants.payment_methods` | `cash` efectivo · `debit` débito · `credit` crédito · `transfer` transferencia o QR |
| `review_menu_items.tags` | Texto libre corto, sin lista cerrada |

### Rango de precio (`merchants.price_range`)

Gasto por persona que declara el dueño. No se calcula desde el menú. Las referencias se ajustan en el seed. Los signos se ven en los filtros y el asistente; la tarjeta, el mapa y la ficha muestran solo el gasto (#381).

| Valor | Se muestra | Gasto por persona |
|---|---|---|
| 1 | $ | Hasta $8.000 |
| 2 | $$ | Hasta $15.000 |
| 3 | $$$ | Hasta $25.000 |
| 4 | $$$$ | Más de $25.000 |

### Horarios (`opening_hours`, RN-41)

- Una fila por franja: `day_of_week` (0 = domingo), `opens_at` y `closes_at` en hora de Argentina.
- **Franja nocturna:** si `closes_at < opens_at`, la franja pasa la medianoche y sigue abierta el día siguiente hasta `closes_at`. "Abierto ahora" mira la franja de hoy y la nocturna de ayer.
- **Bordes:** la apertura es inclusiva y el cierre exclusivo: a la hora exacta de `closes_at` el comercio ya está cerrado.
- **24 horas:** `00:00–00:00` es abierto todo el día, solo ese día.
- **Superposición:** que no haya franjas superpuestas lo valida el servicio en minutos de la semana, así la cola nocturna también choca con las franjas del día siguiente, incluso de sábado a domingo.
- **Edición:** el dueño reemplaza la semana completa en una transacción; la lista vacía borra todas las franjas.
- **Sin horarios:** un comercio sin franjas nunca está abierto.

## Enums

| Enum | Valores |
|---|---|
| `user_role` | `customer`, `admin` |
| `merchant_role` | `owner`, `staff` |
| `verification_token_type` | `email_verification`, `password_reset` |
| `qr_token_type` | `customer` (QR del cliente), `merchant` (QR del comercio) |
| `visit_method` | `customer_shows` (el cliente muestra su QR), `customer_scans` (el cliente escanea el QR del comercio) |
| `redemption_status` | `pending`, `delivered`, `expired`, `cancelled` |
| `review_status` | `published`, `hidden` |
| `meal_time` | `breakfast`, `lunch`, `afternoon_snack`, `dinner`, `late_night` |
| `service_mode` | `dine_in`, `takeaway`, `delivery` |
| `occasion` | `solo`, `couple`, `family`, `friends`, `work` |
| `wait_time` | `under_10`, `from_10_to_20`, `from_20_to_40`, `over_40` |
| `review_flag_status` | `open`, `accepted`, `rejected` |

- Son `pgEnum`: agregar un valor es una migración simple; quitarlo o renombrarlo exige migrar los datos.
- No hay `reward_type`: una recompensa es siempre un producto (RN-26).
- **Reseña borrada:** se representa con `reviews.deleted_at`, no con un valor del enum, para no perder si estaba oculta.

## Diccionario de las tablas centrales

### `users`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| email | TEXT (único, minúsculas) | No | No se puede cambiar en el MVP. Con la baja se reemplaza por un valor anónimo único |
| password_hash | TEXT | No | argon2id |
| name | TEXT 1–80 | No | Nombre para mostrar; el nombre de pila es su primera palabra |
| photo_url | TEXT | Sí | Foto de perfil. Guarda la **ruta** del objeto en Storage que firmó la API (`avatars/<id>/<uuid>.<ext>`), no una URL: la URL pública la arma la API al responder (RN-17, #40) |
| role | ENUM `user_role` | No | Rol global, excluyente (RN-27) |
| email_verified_at | TIMESTAMPTZ | Sí | RN-22 |
| preferences | JSONB | No | Reservado; el MVP no lo usa |
| terms_accepted_at | TIMESTAMPTZ | Sí | Aceptación de términos y privacidad al registrarse |
| deactivated_at | TIMESTAMPTZ | Sí | Baja (RN-23). Un usuario dado de baja no puede iniciar sesión |

### `merchants`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id, name, slug | UUID, TEXT, TEXT (único) | No | El `slug` va en la URL de la ficha |
| type_slug | TEXT (FK merchant_types) | No | Tipo de comercio |
| description | TEXT | Sí | Descripción pública |
| logo_url, cover_url | TEXT | Sí | Rutas firmadas por la API en Supabase Storage (`merchants/<id>/logo/<uuid>.<ext>` y `merchants/<id>/cover/<uuid>.<ext>`). La API arma las URLs públicas al responder (RN-17, #44) |
| address, location | TEXT, geometry(Point, 4326) | No | Obligatorios (RN-20, RN-04) |
| phone, whatsapp, social_links | TEXT, TEXT, JSONB | Sí / Sí / No | Contacto |
| payment_methods, services | TEXT[] | No | Listas cerradas |
| price_range | SMALLINT 1–4 | No | Rango de precio |
| score_sum, review_count | INTEGER | No | Suma y cantidad de la puntuación general de las reseñas publicadas (RN-14) |
| active | BOOLEAN | No | `false` = **Comercio desactivado** (RN-24) |
| search_tsv | tsvector | No | Columna generada para la búsqueda por palabras del asistente y del buscador público de comercios (`#396`) sobre nombre y descripción |

### `merchant_okr_targets`

Metas de OKR configuradas por el dueño para su tablero analítico sobre la OLTP (migración `0016_merchant_analytics_okr_targets`, que también agrega los índices parciales/compuestos `ix_visits_merchant_business_date`, `ix_redemptions_merchant_delivered`, `ix_redemptions_merchant_created`, `ix_stamps_merchant_created`, `ix_stamps_merchant_expires_active` e `ix_favorites_merchant_created`).

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| `merchant_id`, `metric_key` | UUID, TEXT | No | PK compuesta; `metric_key` pertenece al catálogo cerrado de OKRs |
| `target_value` | DOUBLE PRECISION | No | Meta positiva (`CHECK target_value > 0`) |
| `period_kind` | TEXT | No | Horizonte (`monthly` o `quarterly`) |
| `updated_by`, `updated_at` | UUID, TIMESTAMPTZ | No | Dueño que actualizó la meta y fecha de cambio |

### `menu_items`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id, merchant_id, category_id | UUID | No | La categoría es del mismo comercio |
| name, description, price_cents, photo_url | TEXT, TEXT, INTEGER ≥ 0, TEXT | No / Sí / No / Sí | |
| tags | TEXT[] | No | Etiquetas de producto (lista cerrada) |
| available | BOOLEAN | No | `false` = **Producto agotado**: sigue en el menú, tachado |
| archived_at | TIMESTAMPTZ | Sí | **Producto archivado**: sale del menú y desactiva sus recompensas. No se borra |
| sort_order | SMALLINT | No | Orden dentro de la categoría |
| score_sum, review_count | INTEGER | No | Suma y cantidad del puntaje del producto dentro de las reseñas publicadas (`review_menu_items.score`, RN-14) |
| embedding | vector(384) | Sí | Para el asistente |
| search_tsv | tsvector | No | Columna generada para la búsqueda por palabras del asistente y del buscador público de comercios (`#396`) sobre nombre y descripción |

### `rewards`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id, merchant_id | UUID | No | |
| name, description | TEXT 2–80, TEXT | No / Sí | Por ejemplo, "Café de regalo" |
| menu_item_id | UUID (FK compuesta con merchant_id) | No | El producto que se regala, cantidad 1 (RN-26) |
| stamp_cost | SMALLINT 1–50 | No | Costo actual; el canje guarda el suyo |
| active | BOOLEAN | No | Se desactiva a mano o al archivar el producto |

### `stamp_programs`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| merchant_id | UUID (FK, único) | No | Un programa por comercio |
| expiration_days | INTEGER | No | Por defecto 180. CHECK entre 30 y 365 (RN-06) |

### `visits`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| customer_id | UUID (FK users) | No | Quién visitó. Nunca un miembro del comercio (RN-08, en el servicio) |
| merchant_id | UUID (FK merchants) | No | Dónde |
| method | ENUM | No | `customer_shows` (QR del cliente) o `customer_scans` (QR del comercio) |
| staff_id | UUID (FK users) | No | Miembro que confirmó el QR del cliente o mostró el QR del comercio. Nunca el mismo cliente (RN-08) |
| token_jti | UUID (FK qr_tokens, única) | No | El token QR que la probó: un token, una visita (RN-03) |
| business_date | DATE | No | Día de negocio, en hora de Argentina (RN-40). La llena el servicio con `BUSINESS_TZ`. `uq_visits_customer_merchant_business_date` aplica RN-02 y **también cuenta las visitas anuladas** (RN-25) |
| created_at | TIMESTAMPTZ | No | Momento exacto, en UTC |
| voided | BOOLEAN | No | **Visita anulada** (RN-25) |
| voided_by, voided_at, void_reason | UUID (FK users), TIMESTAMPTZ, TEXT | Sí | Quién la anuló, cuándo y por qué. `voided` es verdadero si y solo si `voided_at` y `voided_by` tienen valor |

### `stamps`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| customer_id | UUID (FK users) | No | Dueño del sello |
| merchant_id | UUID (FK merchants) | No | Dónde vale |
| visit_id | UUID (FK visits, única) | No | La visita que lo generó (RN-01) |
| created_at | TIMESTAMPTZ | No | Cuándo se obtuvo |
| expires_at | TIMESTAMPTZ | No | `created_at` + `expiration_days` del programa en ese momento (RN-06). No cambia si el programa cambia |
| voided_at | TIMESTAMPTZ | Sí | Se completa al anular su visita (RN-25) |
| redemption_id | UUID (FK redemptions) | Sí | El canje entregado que lo consumió (RN-09); nulo si está disponible |

- **Saldo de un cliente en un comercio:** los sellos con `redemption_id` nulo, `voided_at` nulo y `expires_at` futuro.
- **Índice:** `ix_stamps_balance` sobre `(customer_id, merchant_id, expires_at)`, parcial con `redemption_id IS NULL AND voided_at IS NULL`.
- **Orden de consumo:** al canjear se consumen los que vencen antes (RN-09).

### `redemptions`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| customer_id | UUID (FK users) | No | Quién canjea |
| merchant_id | UUID (FK merchants) | No | Dónde |
| reward_id | UUID (FK compuesta con merchant_id) | No | Qué canjea; la recompensa es de ese comercio |
| stamp_cost | SMALLINT > 0 | No | Costo en sellos al momento del pedido (RN-07) |
| code | TEXT de 6 dígitos | No | **Código de canje** que ingresa o escanea el empleado. Único entre los pendientes de un comercio (`uq_redemptions_pending_code`) |
| status | ENUM | No | `pending`, `delivered`, `expired` o `cancelled` (RN-07) |
| created_at | TIMESTAMPTZ | No | Pedido |
| expires_at | TIMESTAMPTZ | No | Pedido + 15 min. Pasado ese instante, el servicio lo trata como `expired` y lo marca así la próxima vez que lo lee o escribe |
| delivered_by, delivered_at | UUID (FK users), TIMESTAMPTZ | Sí | Quién lo entregó y cuándo. Nunca el mismo cliente (RN-08) |
| cancelled_at | TIMESTAMPTZ | Sí | Cuándo se canceló |

Hay un único pendiente por cliente y comercio: `UNIQUE (customer_id, merchant_id) WHERE status = 'pending'`.

### `qr_tokens`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| jti | UUID | No | Identificador del token firmado |
| type | ENUM | No | `customer` (QR del cliente) o `merchant` (QR del comercio) |
| customer_id | UUID (FK users) | Sí | Para el tipo `customer` |
| merchant_id | UUID (FK merchants) | Sí | Para el tipo `merchant` |
| issued_by | UUID (FK users) | Sí | Miembro que mostró el QR del comercio |
| issued_at | TIMESTAMPTZ | No | Emisión |
| expires_at | TIMESTAMPTZ | No | Emisión + 60 s como máximo (RN-03) |
| used_at, used_by | TIMESTAMPTZ, UUID (FK users) | Sí | Se completan al usarlo; un token usado se rechaza |

### `reviews`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| visit_id | UUID (FK visits, única) | No | La visita verificada, no anulada (RN-10, RN-11) |
| customer_id, merchant_id | UUID | No | Copiados de la visita para consultar rápido |
| overall | SMALLINT 1–5 | No | Puntuación general: es la que suma a la Puntuación (RN-14) |
| food, service, ambience, cleanliness, value_for_money | SMALLINT 1–5 | Sí | Opcionales: comida, atención, ambiente, limpieza, precio-calidad |
| meal_time, service_mode, occasion, wait_time | ENUM | Sí | Opcionales |
| spend_per_person_cents | INTEGER | Sí | Gasto por persona estimado |
| tags | TEXT[] | No | Etiquetas de reseña (lista cerrada) |
| title | TEXT ≤ 80 | Sí | |
| body | TEXT | No | Entre 80 y 2000 caracteres (RN-10) |
| would_return | BOOLEAN | Sí | ¿Volvería? |
| status | ENUM | No | `published` o `hidden` (RN-16, RN-25) |
| hidden_at, hidden_by, hidden_reason | TIMESTAMPTZ, UUID (FK users), TEXT | Sí | Quién la ocultó, cuándo y por qué |
| deleted_at | TIMESTAMPTZ | Sí | Borrada por su autor o por su baja (RN-13, RN-23): no se ve ni cuenta. Sigue ocupando su visita (RN-11) |
| embedding | vector(384) | Sí | Para el asistente; se recalcula al editar |
| title_redacted, body_redacted | TEXT | Sí | Versión anonimizada de `title` y `body` (RN-42, #322). Es la única que ven el público, el dueño, el asistente y los embeddings; el original es del autor y de la moderación |
| redaction_version | SMALLINT | No | Versión de las reglas con que se anonimizó (`REDACTION_VERSION`); 0 si todavía no se procesó. Una fila con versión menor a la vigente no se muestra ni se indexa (falla cerrado) |
| search_tsv | tsvector | No | Columna generada para la búsqueda por palabras del asistente: sale de `title_redacted` (peso A) y `body_redacted` (B), nunca del original |
| created_at, edited_at | TIMESTAMPTZ | No / Sí | RN-12, RN-13 |

El servicio garantiza, porque la base no puede, que haya al menos un producto reseñado por reseña y que se respeten las ventanas de 7 días y de 48 h.

### `review_photos`, `review_replies` y `review_flags`

- **`review_photos`:** hasta 3 por reseña (`sort_order` de 0 a 2). La columna `url` guarda la **ruta** del objeto que firmó la API (`reviews/<review_id>/<uuid>.<ext>`), no una URL: la URL pública del bucket la arma la API al responder, igual que con `users.photo_url` (RN-17, #62).
- **`review_replies`:** una por reseña, del dueño (RN-18). La columna `user_id` registra al dueño que creó o editó por última vez la respuesta, la autorización consulta `merchant_members` (RN-20) y el borrado de la respuesta es físico. Lleva `body_redacted` y `redaction_version` con el mismo criterio que las reseñas (RN-42): sin la versión vigente la respuesta no se muestra.
- **`review_menu_items`:** `custom_name_redacted` y `comment_redacted` son la versión anonimizada del nombre libre y del comentario del plato (RN-42); se muestran solo si la reseña tiene la versión vigente.
- **`review_flags`:**
  - una denuncia por usuario y reseña (RN-16);
  - el CHECK queda en `(status = 'open') = (resolved_at IS NULL AND resolved_by IS NULL)`.

### `idempotency_keys`

Guarda la respuesta de un `POST` con `Idempotency-Key`, para que un reintento devuelva lo mismo.

- **Clave primaria:** `(user_id, route, key)`, para que la misma clave no choque entre rutas.
- **`request_hash`:** un reintento con la misma clave y otro cuerpo responde 422.
- **Vencimiento:** la respuesta se puede recuperar durante 24 h. En caja (`POST /merchants/:merchantId/visits`, `POST /merchants/:merchantId/visits/scan`, `POST /merchants/:merchantId/redemptions/deliver`) y al pedir un canje (`POST /me/redemptions`), operar con clave purga las filas vencidas del mismo usuario y ruta.

### `assistant_queries`

Registra el uso del asistente y permite reservar la cuota antes de consultar herramientas o proveedores de IA.

| Columna | Tipo | Nulo | Significado |
|---|---|---|---|
| `id` | UUID | No | Identificador de la consulta |
| `customer_id` | UUID (FK `users`, RESTRICT) | No | Cliente que hizo la consulta |
| `question` | TEXT (1..500 caracteres) | No | Pregunta ya anonimizada (RN-42): es la que se envía al proveedor de IA y se guarda; el original no se guarda ni se registra en los logs |
| `tools_used` | JSONB, array de nombres | No | Herramientas que se usaron; empieza vacío |
| `answer` | TEXT | Sí | Mensaje final del servidor; `NULL` mientras hay una reserva activa. En una repregunta guarda `clarification:<dimensión>` |
| `kind` | TEXT (`reply`, `abstention` o `clarification`) | No | Cómo terminó la consulta; las filas anteriores a #278 quedan como `reply` (CHECK `ck_assistant_queries_kind`) |
| `prompt_tokens`, `completion_tokens` | INTEGER (>= 0) | No | Tokens del proveedor de IA que usó la consulta; 0 mientras es una reserva (CHECK `ck_assistant_queries_tokens`) |
| `created_at` | TIMESTAMPTZ | No | Momento en que se reservó la consulta |

- La cuota cuenta hasta 20 respuestas (`reply` o `abstention`) por día de negocio argentino, un tope técnico de 40 filas completadas por día contando las repreguntas, 3 por minuto móvil y una consulta en curso por Cliente (RN-31). Una abstención entregada cuenta; una repregunta no descuenta de las 20; una falla libera la reserva y no consume cupo.
- Al reservar, la transacción bloquea al Cliente verificado y crea la fila antes de cualquier trabajo con el asistente. La respuesta exitosa completa `answer` y `tools_used`; si el proceso deja una reserva abandonada, se considera vencida a los 2 min y se purga al reservar de nuevo.
- Las filas completas de más de 30 días también se purgan al reservar otra consulta. No hay tarea programada, así que la retención es una purga al uso y no un vencimiento garantizado en tiempo real.
- El índice `ix_assistant_queries_customer_created` soporta las lecturas por Cliente y fecha, y `ix_assistant_queries_created`, la suma de tokens del día en modo sin cadena (`ASSISTANT_DAILY_TOKEN_LIMIT`); con la cadena activa (`RN-44`), el consumo diario se controla por proveedor en `assistant_provider_state`. La ubicación no se guarda en esta tabla.

### `places` y vistas del catálogo (`merchant_insights`, `menu_item_insights`, #325)

- **`places`:** zonas y puntos de referencia de Corrientes capital con `slug` único (`uq_places_slug`, `^[a-z0-9-]+$`), `name` (`ck_places_name_length`, `2..80`), `aliases` (`text[]`), `center` (`geometry(Point, 4326)`, con índices GiST `ix_places_center` e `ix_places_center_geography` y trigramas `ix_places_name_trgm`) y `radius_meters` (`100..20.000`).
- **Funciones parametrizadas y vistas SQL sin crons (plan `#320`, D11):** definidas en la migración `0010` (`merchant_insights_for_redaction(p_redaction_version)` y `menu_item_insights_for_redaction(p_redaction_version)`), expuestas también como vistas `WITH (security_invoker = true)` (`merchant_insights` y `menu_item_insights`) declaradas con `.existing()` en `agent-catalog-views.ts` (sin re-exportar en `schema/index.ts` para evitar lecturas accidentales desde la API). Las vistas fijan el literal `p_redaction_version = 1` solo para inspección SQL manual; la API consulta siempre las funciones pasando `REDACTION_VERSION` de `@cartio/shared` para fallar cerrado si la versión sube sin migración (`RN-42`), y si sube `REDACTION_VERSION` debe crearse una migración que actualice las vistas. Las funciones aplican `RN-15`, `RN-24`, `RN-26` y `RN-30` (solo comercios activos, productos no archivados, recompensas activas sobre productos no archivados y reseñas publicadas, no borradas, con `redaction_version = REDACTION_VERSION` y `body_redacted IS NOT NULL`):
  - `merchant_insights`: cantidad de reseñas visibles (`published_review_count`), promedios de subpuntajes, proporción de `would_return`, conteos de etiquetas de reseña, distribuciones de `occasion`/`meal_time`/`service_mode`, mediana de gasto por persona, espera típica, reseñas de los últimos 90 días, precios del menú disponible (mínimo, mediano, máximo), conteos por etiqueta alimentaria, categorías con platos disponibles, cantidad de recompensas activas y la recompensa más barata en sellos.
  - `menu_item_insights`: etiquetas, disponibilidad, precio, `score_sum`, `review_count` y `adjusted_score` desde `menu_items` (`RN-14`/`RN-15`), más `recommend_rate` y `recent_comments_redacted` (hasta 2 `comment_redacted` recientes no vacíos de reseñas elegibles filtradas por `redaction_version`, `RN-42`).

### `assistant_provider_state`

Guarda el estado operativo de cada entrada (`<provider>:<model>`) de la cadena de proveedores de IA (`RN-44`, `#324`, migración `0011`) para que las pausas por cuota agotada y el contador diario de tokens sobrevivan a reinicios de Render sin tareas programadas.

| Columna | Tipo | Nulo | Significado |
|---|---|---|---|
| `provider_key` | TEXT (3..160 caracteres) | No | Clave primaria con formato `<provider>:<model>` (por ejemplo `groq:openai/gpt-oss-120b`) |
| `paused_until` | TIMESTAMPTZ | Sí | Instante hasta el cual el proveedor queda en pausa para esa entrada (`NULL` si está disponible) |
| `pause_reason` | TEXT | Sí | Motivo de la pausa: `rate_limit_minute`, `rate_limit_daily` o `transient` (`CHECK ck_assistant_provider_state_pause_reason`) |
| `tokens_used_today` | INTEGER (>= 0) | No | Tokens acumulados para el día `usage_day` (`CHECK ck_assistant_provider_state_tokens`) |
| `usage_day` | DATE | No | Día **UTC** al que corresponde `tokens_used_today` (`RN-44`, excepción a `RN-40`); se reinicia automáticamente cuando entra una escritura de un día UTC posterior |
| `updated_at` | TIMESTAMPTZ | No | Última actualización del estado |

- No almacena preguntas, respuestas ni datos personales (`RN-42`).

### `assistant_plan_cache`

Almacena planes o especificaciones de búsqueda ya validadas para preguntas equivalentes (`RN-45`, `#326`, migración `0012`), evitando repetir la llamada de planificación al LLM mientras las herramientas siguen consultando la base en vivo (`RN-30`).

| Columna | Tipo | Nulo | Significado |
|---|---|---|---|
| `id` | UUID | No | Clave primaria (`pk_assistant_plan_cache`) |
| `question_normalized` | TEXT (1..500 caracteres) | No | Pregunta anonimizada y normalizada (`uq_assistant_plan_cache_question`) |
| `embedding` | VECTOR(384) | No | Embedding de consulta (`Xenova/multilingual-e5-small`, prefijo `query:`) con índice HNSW `ix_assistant_plan_cache_embedding` (`vector_cosine_ops`) |
| `spec` | JSONB | No | Especificación o plan de búsqueda validado por el servidor |
| `prompt_version` | TEXT (1..64 caracteres) | No | Versión del prompt de comprensión de la consulta que originó `spec` (prefijo `spec-v1-r<REDACTION_VERSION>-<hash>`, índice `ix_assistant_plan_cache_prompt_version`) |
| `hits` | INTEGER (>= 0) | No | Cantidad de reutilizaciones de la entrada (`CHECK ck_assistant_plan_cache_hits`) |
| `created_at` | TIMESTAMPTZ | No | Instante de creación de la entrada |
| `last_used_at` | TIMESTAMPTZ | No | Último uso registrado; soporta el vencimiento y la poda (`ix_assistant_plan_cache_eviction` en `(last_used_at, hits)`) |

- Solo almacena preguntas ya anonimizadas (`RN-42`), nunca preguntas originales, respuestas ni coordenadas/timestamps resueltos.
- La invalidación por `prompt_version`, el vencimiento y el tope de filas se limpian en la próxima escritura, sin tareas programadas.

### `assistant_memory_settings`

Consentimiento del cliente para la memoria del asistente (`RN-43`, `#327`, migración `0014`). Sin fila, la memoria está apagada.

| Columna | Tipo | Nulo | Significado |
|---|---|---|---|
| `customer_id` | UUID | No | Clave primaria y FK a `users` (`ON DELETE RESTRICT`); el cliente dueño de la decisión |
| `enabled` | BOOLEAN (`DEFAULT false`) | No | Memoria activada; apagada por defecto |
| `consented_at` | TIMESTAMPTZ | Sí | Cuándo la activó (`CHECK ck_assistant_memory_settings_consent`: `enabled` exige este dato) |
| `updated_at` | TIMESTAMPTZ | No | Último cambio |

### `assistant_memories`

Memorias del cliente que el asistente puede aplicar a sus búsquedas (`RN-43`): preferencias con clave cerrada (`#327`, migración `0014`) y datos libres con embedding (`#328`, migración `0015`). Solo existen con la memoria activada; apagarla o darse de baja borra todas las filas del cliente.

| Columna | Tipo | Nulo | Significado |
|---|---|---|---|
| `id` | UUID | No | Clave primaria |
| `customer_id` | UUID | No | FK a `users` (`ON DELETE RESTRICT`) |
| `kind` | TEXT | No | `preference` (clave cerrada) o `fact` (dato libre, `#328`) (`ck_assistant_memories_kind`) |
| `key` | TEXT | Sí | Clave cerrada: `diet`, `avoid`, `budget`, `area`, `likes_type`, `dislikes_type`, `occasion_default`. Obligatoria en `preference` y nula en `fact` (`ck_assistant_memories_key`) |
| `value` | TEXT (1..60 en `preference`, 8..160 en `fact`) | No | En `preference`, valor validado contra el vocabulario del catálogo; en `fact`, la frase ya anonimizada (`ck_assistant_memories_value_length`) |
| `polarity` | TEXT | No | `positive` o `negative` (`ck_assistant_memories_polarity`) |
| `source` | TEXT | No | `explicit` (lo dijo el cliente) o `inferred` (`ck_assistant_memories_source`) |
| `status` | TEXT | No | `active` o `pending`; lo deducido queda pendiente hasta repetirse otro día (`ck_assistant_memories_status`, `pending_inferred`) |
| `confidence` | DOUBLE PRECISION (`DEFAULT 1`) | No | Entre 0 y 1 (`ck_assistant_memories_confidence`) |
| `seen_count` | INTEGER (>= 1) | No | Cuántos días distintos se vio la preferencia (`ck_assistant_memories_seen_count`) |
| `last_seen_day` | DATE | No | Último día de negocio en que se vio (`RN-40`) |
| `last_used_at` | TIMESTAMPTZ | No | Última vez que se aplicó; define el vencimiento |
| `expires_at` | TIMESTAMPTZ | No | `preference`: vence a los 90 días (explícita), 30 (inferida activa) o 14 (pendiente). `fact`: 180 días sin uso (explícito), 30 (deducido) o 14 (pendiente). `ck_assistant_memories_expires` exige `expires_at > created_at` |
| `embedding` | VECTOR(384) | Sí | Solo `fact`: embedding del texto anonimizado con `multilingual-e5-small` (`ck_assistant_memories_fact_embedding`). Sin índice vectorial: la búsqueda es exacta y filtrada por `customer_id` |
| `importance` | SMALLINT (1..3) | Sí | Solo `fact`: entra en el puntaje de retención (`ck_assistant_memories_importance`) |
| `created_at`, `updated_at` | TIMESTAMPTZ | No | Alta y último cambio |

- Índices únicos parciales (solo `kind = 'preference'`; los `fact` no tienen unicidad por valor): una fila activa por `(customer_id, key)` para `diet`, `budget`, `area` y `occasion_default` (`uq_assistant_memories_active_single`); una por `(customer_id, key, value)` para `avoid`, `likes_type` y `dislikes_type` (`uq_assistant_memories_active_multi`); y una pendiente por `(customer_id, key, value)` (`uq_assistant_memories_pending`). Más `ix_assistant_memories_customer_status` y `ix_assistant_memories_customer_expires`.
- Tope de 20 preferencias por cliente y, aparte, de 20 datos libres (`fact`) por cliente, que borra el de menor puntaje; lo vencido y lo que sobra se limpia en la próxima escritura, sin tareas programadas.
- Son datos sensibles cuando hay restricciones de salud (Ley 25.326): no se guardan conversaciones ni datos personales (`RN-42`), el cliente las ve y las borra desde `/api/v1/assistant/memories`.

### `search_synonyms`

Diccionario curado en base para normalización determinista de modismos argentinos y alias frecuentes hacia el vocabulario canónico del asistente (`#331`, migración `0013`).

| Columna | Tipo | Nulo | Significado |
|---|---|---|---|
| `id` | UUID (`DEFAULT gen_random_uuid()`) | No | Identificador (`pk_search_synonyms`) |
| `term` | TEXT (1..80 caracteres) | No | Expresión o modismo normalizado sin tildes y en minúsculas (`uq_search_synonyms_term`, `ck_search_synonyms_term_length`) |
| `target_kind` | TEXT | No | Destino del mapeo (`ck_search_synonyms_target_kind`): `canonical_term`, `menu_item_tag`, `merchant_type`, `menu_category`, `service`, `payment_method`, `occasion`, `meal_time`, `service_mode`, `wait_time` o `review_tag` |
| `target_value` | TEXT (1..80 caracteres) | No | Valor canónico de destino en `@cartio/shared`, categoría o término normalizado (`ck_search_synonyms_target_value_length`) |
| `created_at` | TIMESTAMPTZ | No | Momento de alta |

- Restricción única sobre `(term)` (`uq_search_synonyms_term`) e índice `ix_search_synonyms_target_kind` sobre `target_kind`.
- El seed (`apps/api/src/modules/assistant/assistant-search-synonyms.catalog.ts`, re-exportado en `apps/api/src/db/seed/catalog/search-synonyms.ts`) carga 56 mapeos curados; no almacena datos personales ni entradas de usuarios (`RN-42`).

## Políticas referenciales

| Relación | Al borrar el padre | Motivo |
|---|---|---|
| users → visits, stamps, redemptions, reviews | RESTRICT | Historial trazable. Un usuario no se borra: se da de baja (RN-23) |
| merchants → todo lo que cuelga | RESTRICT | Un comercio se desactiva (`active = false`), no se borra (RN-24) |
| menu_items → review_menu_items, rewards | RESTRICT | Un producto se archiva (`archived_at`), no se borra |
| users → sessions, verification_tokens | CASCADE | Sin usuario, sus sesiones y tokens no tienen sentido |
| reviews → review_menu_items, review_photos, review_replies | CASCADE | Son partes de la reseña; solo se borran con ella |
| users → merchant_members | CASCADE | La membresía no tiene valor sin el usuario |
| users → favorites | CASCADE | La lista de favoritos es del usuario |
| users → idempotency_keys | CASCADE | Son respuestas guardadas de sus pedidos |
| users → assistant_queries, review_flags, review_replies, reviews.hidden_by | RESTRICT | Registro de uso (RN-31) y de moderación |

## Baja del usuario (anonimización, RN-23)

En una sola transacción:
- **`users`:** `email` pasa a `deleted-<id>@invalid`, `name` pasa a "Usuario dado de baja", `password_hash` se reemplaza por un valor que no corresponde a ninguna contraseña, y `photo_url` y `preferences` se vacían. Se completa `deactivated_at`.
- **`sessions`:** todas revocadas y `user_agent` vacío.
- **`verification_tokens`:** se borran.
- **`stamps`:** los disponibles se marcan como vencidos (`expires_at = now()`).
- **`redemptions`:** las pendientes pasan a `cancelled`.
- **`favorites`, `assistant_queries`, `idempotency_keys`:** se borran.
- **`merchant_members`:** se borran sus membresías de empleado. Si es dueño, la baja se rechaza.
- **`reviews`:** según lo que eligió el usuario, se conservan o se marcan con `deleted_at`. Las fotos de las borradas se eliminan del bucket. Al mostrar una reseña conservada de una cuenta dada de baja, se usa el nombre completo «Usuario dado de baja» en lugar de extraer el nombre de pila.
- **Lo que se conserva:** las visitas y los canjes, y las reseñas que el usuario eligió conservar, con el usuario anonimizado. Es una seudonimización: el texto de una reseña conservada puede tener datos personales.

La transacción captura primero las referencias de las fotos involucradas. Una vez confirmado el commit, la API elimina del bucket el avatar y las fotos de las reseñas que el usuario eligió borrar. Si falla Storage, la baja sigue confirmada y se sigue el [procedimiento de recuperación](deployment.md#limpieza-de-fotos-por-baja-de-cuenta).

## Datos sensibles

| Dato | Clasificación | Tratamiento |
|---|---|---|
| `users.email` | Personal | Visible solo para el propio usuario y el admin. Se anonimiza con la baja |
| `users.password_hash` | Credencial | argon2id; nunca sale de la API ni de los logs |
| `sessions`, `verification_tokens` | Credencial | Solo se guardan hasheados |
| `sessions.user_agent` | Personal | Lo ve solo su dueño, traducido a navegador y sistema; el texto no sale de la API. Se vacía con la baja |
| Ubicación del cliente | Personal | Viaja solo en memoria en búsquedas, consultas del asistente (si el cliente la activó con permiso previo, #279) y en el escaneo del QR del comercio. No se guarda y los logs la redactan; en búsqueda cercana, los proveedores de IA reciben las distancias calculadas, no las coordenadas (`location`, `latitude`, `longitude`, `lat`, `lng`) |
| `assistant_queries.question`, `.answer` | Personal | La pregunta ya anonimizada (`RN-42`) se envía a los proveedores activos de la cadena (`RN-44`, excluyendo los que entrenan si hay contexto); las filas se purgan al siguiente pedido después de 30 días, no por una tarea programada |
| `assistant_plan_cache.question_normalized`, `.embedding` | Personal | Almacena únicamente preguntas independientes ya anonimizadas (`RN-42`, `RN-45`); cualquier cambio de `REDACTION_VERSION` invalida las filas previas y la poda al escribir elimina entradas vencidas (30 días) o fuera de tope |
| `assistant_memories.value`, `assistant_memory_settings` | Sensible | Preferencias del cliente, que pueden revelar restricciones de salud (Ley 25.326). Solo existen con la memoria activada por el cliente (`RN-43`); se borran al apagarla o al darse de baja, no se loguean (los logs llevan motivos y cantidades) y con la memoria activada no se envían a proveedores que entrenan con los datos |
| Reseñas y fotos | Pública | Se muestran con el nombre de pila del autor |
