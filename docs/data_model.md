# Modelo de datos

La fuente de verdad del esquema son las migraciones de `apps/api/drizzle/`, generadas desde `apps/api/src/db/schema/`. Este documento explica lo que las migraciones no dicen: el significado de cada tabla, sus restricciones y qué pasa al borrar.

Describe el **modelo decidido para el MVP**. Lo que todavía no está en la base lleva la marca **(0003)** y se resume en [Cambios pendientes de migración](#cambios-pendientes-de-migración-0003). Esa sección se borra cuando la migración entra.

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
| `sessions` | — | Refresh tokens hasheados, con familia, rotación y revocación |
| `verification_tokens` | — | Tokens de un solo uso, hasheados: verificación de email (24 h) y recuperación de contraseña (1 h), que también usa el dueño nuevo para definir su contraseña (RN-20) |
| `merchant_types` | Tipo de comercio | Lista cerrada: restaurante, cafetería, heladería, comida rápida, panadería |
| `merchants` | Comercio | Perfil, ubicación (`geometry(Point, 4326)`), contacto, servicios, medios de pago, rango de precio, puntuación cacheada y estado activo |
| `opening_hours` | Horario | Franjas de apertura por día de la semana (RN-41) |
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
| `assistant_queries` | Consulta al asistente | Registro de consultas, para el límite diario (RN-31); se purga a los 30 días |
| `idempotency_keys` | — | Respuesta guardada de `POST /visits` y `POST /redemptions` por `Idempotency-Key`: un reintento devuelve la misma respuesta |

El esquema completo, columna por columna, está en `apps/api/src/db/schema/` (un archivo por área: `auth`, `merchants`, `menu`, `loyalty`, `reviews`, `misc`). Abajo va el diccionario de las tablas centrales y de lo que el código no explica solo.

## Convenciones del esquema

- **Nombres de constraints e índices:** `pk_<tabla>`, `fk_<tabla>_<qué>`, `uq_<tabla>_<columnas>`, `ck_<tabla>_<regla>`, `ix_<tabla>_<columnas>`. El repositorio traduce los errores de la base por ese nombre.
- **"Del mismo comercio" lo impone la base, con FKs compuestas sobre `(id, merchant_id)`:**
  - la categoría de un producto (`fk_menu_items_category_same_merchant`);
  - el producto de una recompensa;
  - la recompensa de un canje;
  - el plato de una reseña.
  - La reseña y el sello usan además `(visit_id, customer_id, merchant_id)`, para que la visita sea de ese cliente en ese comercio (RN-10 en `fk_reviews_visit_same_customer_merchant`, RN-01 en `fk_stamps_visit_same_customer_merchant`).
  - **(0003)** El sello también se ata a su canje con `(redemption_id, customer_id, merchant_id)`.
- **Extensiones:** la migración `0000_enable_extensions` habilita `postgis` y `vector` antes del esquema. Es una migración `--custom`, porque Drizzle no genera extensiones.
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
  - Índice HNSW `vector_cosine_ops` en `menu_items`, `reviews` y `review_menu_items`. **(0003)** El de `reviews` pasa a ser parcial, sobre las publicadas y no borradas.
  - El embedding se recalcula cuando cambia el texto: alta y edición de reseñas y de productos.
- **Tipos de comercio:** `merchant_types.slug` va en inglés (`restaurant`, `cafe`, `ice_cream_shop`, `fast_food`, `bakery`); `name` es el texto en español que se muestra.
- **Puntuación cacheada (RN-14):** **(0003)** `score_sum` + `review_count` guardan siempre la suma y la cantidad de reseñas publicadas. La **Puntuación** es `score_sum / review_count`. "Nuevo" (menos de 3) se decide al mostrar. El **Puntaje ajustado** de RN-15 se calcula al consultar. Lo mantiene el servicio en la misma transacción que cambia la reseña.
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

Gasto por persona que declara el dueño. No se calcula desde el menú. Las referencias se ajustan en el seed.

| Valor | Se muestra | Gasto por persona |
|---|---|---|
| 1 | $ | Hasta $8.000 |
| 2 | $$ | Hasta $15.000 |
| 3 | $$$ | Hasta $25.000 |
| 4 | $$$$ | Más de $25.000 |

### Horarios (`opening_hours`, RN-41)

- Una fila por franja: `day_of_week` (0 = domingo), `opens_at` y `closes_at` en hora de Argentina.
- **Franja nocturna:** si `closes_at < opens_at`, la franja pasa la medianoche y sigue abierta el día siguiente hasta `closes_at`. "Abierto ahora" mira la franja de hoy y la nocturna de ayer.
- **24 horas:** `00:00–00:00` es abierto todo el día **(0003)**.
- **Superposición:** que no haya franjas superpuestas en el mismo día lo valida el servicio.
- **Sin horarios:** un comercio sin franjas nunca está abierto.

## Enums

| Enum | Valores |
|---|---|
| `user_role` | `customer`, `admin` |
| `merchant_role` | `owner`, `staff` |
| `verification_token_type` | `email_verification`, `password_reset` |
| `qr_token_type` | `customer` (QR del cliente), `merchant` (QR del comercio) |
| `visit_method` | `customer_shows` (el cliente muestra su QR), `customer_scans` (el cliente escanea el QR del comercio) |
| `redemption_status` | `pending`, `delivered`, `expired`, `cancelled` **(0003)** |
| `review_status` | `published`, `hidden` |
| `meal_time` | `breakfast`, `lunch`, `afternoon_snack`, `dinner`, `late_night` |
| `service_mode` | `dine_in`, `takeaway`, `delivery` |
| `occasion` | `solo`, `couple`, `family`, `friends`, `work` |
| `wait_time` | `under_10`, `from_10_to_20`, `from_20_to_40`, `over_40` |
| `review_flag_status` | `open`, `accepted`, `rejected` |

- Son `pgEnum`: agregar un valor es una migración simple; quitarlo o renombrarlo exige migrar los datos.
- **(0003)** `reward_type` se elimina: una recompensa es siempre un producto (RN-26).
- **Reseña borrada:** se representa con `reviews.deleted_at`, no con un valor del enum, para no perder si estaba oculta.

## Diccionario de las tablas centrales

### `users`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| email | TEXT (único, minúsculas) | No | No se puede cambiar en el MVP. Con la baja se reemplaza por un valor anónimo único |
| password_hash | TEXT | No | argon2id |
| name | TEXT 1–80 | No | Nombre para mostrar; el nombre de pila es su primera palabra |
| photo_url | TEXT | Sí | Foto de perfil |
| role | ENUM `user_role` | No | Rol global, excluyente (RN-27) |
| email_verified_at | TIMESTAMPTZ | Sí | RN-22 |
| preferences | JSONB | No | Reservado; el MVP no lo usa |
| terms_accepted_at | TIMESTAMPTZ | Sí | **(0003)** Aceptación de términos y privacidad al registrarse |
| deactivated_at | TIMESTAMPTZ | Sí | **(0003)** Baja (RN-23). Un usuario dado de baja no puede iniciar sesión |

### `merchants`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id, name, slug | UUID, TEXT, TEXT (único) | No | El `slug` va en la URL de la ficha |
| type_slug | TEXT (FK merchant_types) | No | Tipo de comercio |
| description, logo_url, cover_url | TEXT | Sí | Perfil e imágenes (Supabase Storage) |
| address, location | TEXT, geometry(Point, 4326) | No | Obligatorios (RN-20, RN-04) |
| phone, whatsapp, social_links | TEXT, TEXT, JSONB | Sí / Sí / No | Contacto |
| payment_methods, services | TEXT[] | No | Listas cerradas |
| price_range | SMALLINT 1–4 | No | Rango de precio |
| score_sum, review_count | INTEGER | No | **(0003)** `score_sum` reemplaza a `average_score_cache` (RN-14) |
| active | BOOLEAN | No | `false` = **Comercio desactivado** (RN-24) |

### `menu_items`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id, merchant_id, category_id | UUID | No | La categoría es del mismo comercio |
| name, description, price_cents, photo_url | TEXT, TEXT, INTEGER ≥ 0, TEXT | No / Sí / No / Sí | |
| tags | TEXT[] | No | Etiquetas de producto (lista cerrada) |
| available | BOOLEAN | No | `false` = **Producto agotado**: sigue en el menú, tachado |
| archived_at | TIMESTAMPTZ | Sí | **(0003)** **Producto archivado**: sale del menú y desactiva sus recompensas. No se borra |
| sort_order | SMALLINT | No | Orden dentro de la categoría |
| score_sum, review_count | INTEGER | No | **(0003)** Suma y cantidad del puntaje del producto dentro de las reseñas publicadas (`review_menu_items.score`, RN-14) |
| embedding | vector(384) | Sí | Para el asistente |

### `rewards`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id, merchant_id | UUID | No | |
| name, description | TEXT 2–80, TEXT | No / Sí | Por ejemplo, "Café de regalo" |
| menu_item_id | UUID (FK compuesta con merchant_id) | No **(0003)** | El producto que se regala, cantidad 1 (RN-26) |
| stamp_cost | SMALLINT 1–50 | No | Costo actual; el canje guarda el suyo |
| active | BOOLEAN | No | Se desactiva a mano o al archivar el producto |

**(0003)** Se eliminan `type`, `discount_percent`, `daily_limit` y sus CHECK.

### `stamp_programs`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| merchant_id | UUID (FK, único) | No | Un programa por comercio |
| expiration_days | INTEGER | No | Por defecto 180. **(0003)** CHECK entre 30 y 365 (RN-06) |

### `visits`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| customer_id | UUID (FK users) | No | Quién visitó. Nunca un miembro del comercio (RN-08, en el servicio) |
| merchant_id | UUID (FK merchants) | No | Dónde |
| method | ENUM | No | `customer_shows` (QR del cliente) o `customer_scans` (QR del comercio) |
| staff_id | UUID (FK users) | No **(0003)** | Miembro que confirmó el QR del cliente o mostró el QR del comercio. Nunca el mismo cliente (RN-08) |
| token_jti | UUID (FK qr_tokens, única) | No | El token QR que la probó: un token, una visita (RN-03) |
| business_date | DATE | No | Día de negocio, en hora de Argentina (RN-40). La llena el servicio con `BUSINESS_TZ`. `uq_visits_customer_merchant_business_date` aplica RN-02 y **también cuenta las visitas anuladas** (RN-25) |
| created_at | TIMESTAMPTZ | No | Momento exacto, en UTC |
| voided | BOOLEAN | No | **Visita anulada** (RN-25) |
| voided_by, voided_at, void_reason | UUID (FK users), TIMESTAMPTZ, TEXT | Sí | Quién la anuló, cuándo y por qué. **(0003)** `voided` es verdadero si y solo si `voided_at` y `voided_by` tienen valor |

### `stamps`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| customer_id | UUID (FK users) | No | Dueño del sello |
| merchant_id | UUID (FK merchants) | No | Dónde vale |
| visit_id | UUID (FK visits, única) | No | La visita que lo generó (RN-01) |
| created_at | TIMESTAMPTZ | No | Cuándo se obtuvo |
| expires_at | TIMESTAMPTZ | No | `created_at` + `expiration_days` del programa en ese momento (RN-06). No cambia si el programa cambia |
| voided_at | TIMESTAMPTZ | Sí | **(0003)** Se completa al anular su visita (RN-25) |
| redemption_id | UUID (FK redemptions) | Sí | El canje entregado que lo consumió (RN-09); nulo si está disponible |

- **Saldo de un cliente en un comercio:** los sellos con `redemption_id` nulo, `voided_at` nulo y `expires_at` futuro.
- **Índice:** `ix_stamps_balance` sobre `(customer_id, merchant_id, expires_at)`. **(0003)** Pasa a ser parcial, con `redemption_id IS NULL AND voided_at IS NULL`.
- **Orden de consumo:** al canjear se consumen los que vencen antes (RN-09).

### `redemptions`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| customer_id | UUID (FK users) | No | Quién canjea |
| merchant_id | UUID (FK merchants) | No | Dónde |
| reward_id | UUID (FK compuesta con merchant_id) | No | Qué canjea; la recompensa es de ese comercio |
| stamp_cost | SMALLINT > 0 | No | **(0003)** Costo en sellos al momento del pedido (RN-07) |
| code | TEXT de 6 dígitos | No | **Código de canje** que ingresa o escanea el empleado. Único entre los pendientes de un comercio (`uq_redemptions_pending_code`) |
| status | ENUM | No | `pending`, `delivered`, `expired` o `cancelled` (RN-07) |
| created_at | TIMESTAMPTZ | No | Pedido |
| expires_at | TIMESTAMPTZ | No | Pedido + 15 min. Pasado ese instante, el servicio lo trata como `expired` y lo marca así la próxima vez que lo lee o escribe |
| delivered_by, delivered_at | UUID (FK users), TIMESTAMPTZ | Sí | Quién lo entregó y cuándo. Nunca el mismo cliente (RN-08) |
| cancelled_at | TIMESTAMPTZ | Sí | **(0003)** Cuándo se canceló |

**(0003)** Hay un único pendiente por cliente y comercio: `UNIQUE (customer_id, merchant_id) WHERE status = 'pending'`.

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
| food, service, ambience, cleanliness, value_for_money | SMALLINT 1–5 | Sí **(0003)** | Opcionales: comida, atención, ambiente, limpieza, precio-calidad |
| meal_time, service_mode, occasion, wait_time | ENUM | Sí **(0003)** | Opcionales |
| spend_per_person_cents | INTEGER | Sí | Gasto por persona estimado |
| tags | TEXT[] | No | Etiquetas de reseña (lista cerrada) |
| title | TEXT ≤ 80 | Sí | |
| body | TEXT | No | Entre 80 y 2000 caracteres. **(0003)** Se suma el máximo |
| would_return | BOOLEAN | Sí **(0003)** | ¿Volvería? |
| status | ENUM | No | `published` o `hidden` (RN-16, RN-25) |
| hidden_at, hidden_by, hidden_reason | TIMESTAMPTZ, UUID (FK users), TEXT | Sí | **(0003)** Quién la ocultó, cuándo y por qué |
| deleted_at | TIMESTAMPTZ | Sí | **(0003)** Borrada por su autor (RN-13): no se ve ni cuenta |
| embedding | vector(384) | Sí | Para el asistente; se recalcula al editar |
| created_at, edited_at | TIMESTAMPTZ | No / Sí | RN-12, RN-13 |

El servicio garantiza, porque la base no puede, que haya al menos un producto reseñado por reseña y que se respeten las ventanas de 7 días y de 48 h.

### `review_photos`, `review_replies` y `review_flags`

- **`review_photos`:** hasta 3 por reseña (`sort_order` de 0 a 2). La `url` apunta al bucket público de Supabase Storage (RN-17).
- **`review_replies`:** una por reseña, del dueño (RN-18). El servicio valida que `user_id` sea el dueño del comercio.
- **`review_flags`:**
  - una denuncia por usuario y reseña (RN-16);
  - **(0003)** el CHECK queda en `(status = 'open') = (resolved_at IS NULL AND resolved_by IS NULL)`.

### `idempotency_keys`

**(0003)**
- **Clave primaria:** `(user_id, route, key)`, para que la misma clave no choque entre rutas.
- **`request_hash`:** un reintento con la misma clave y otro cuerpo responde 422.
- **Purga:** las filas se purgan a las 24 h.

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
| users → assistant_queries, review_flags, review_replies | RESTRICT | Registro de uso (RN-31) y de moderación |

## Baja del usuario (anonimización, RN-23)

En una sola transacción:
- **`users`:** `email` pasa a `deleted-<id>@invalid`, `name` pasa a "Usuario dado de baja", `password_hash` se reemplaza por un valor que no corresponde a ninguna contraseña, y `photo_url` y `preferences` se vacían. Se completa `deactivated_at`.
- **`sessions`:** todas revocadas.
- **`verification_tokens`:** se borran.
- **`stamps`:** los disponibles se marcan como vencidos (`expires_at = now()`).
- **`redemptions`:** las pendientes pasan a `cancelled`.
- **`favorites`, `assistant_queries`:** se borran.
- **`merchant_members`:** se borran sus membresías de empleado. Si es dueño, la baja se rechaza.
- **`reviews`:** según lo que eligió el usuario, se conservan o se marcan con `deleted_at`. Las fotos de las borradas se eliminan del bucket.
- **Lo que se conserva:** las visitas y los canjes, y las reseñas que el usuario eligió conservar, con el usuario anonimizado. Es una seudonimización: el texto de una reseña conservada puede tener datos personales.

## Datos sensibles

| Dato | Clasificación | Tratamiento |
|---|---|---|
| `users.email` | Personal | Visible solo para el propio usuario y el admin. Se anonimiza con la baja |
| `users.password_hash` | Credencial | argon2id; nunca sale de la API ni de los logs |
| `sessions`, `verification_tokens` | Credencial | Solo se guardan hasheados |
| Ubicación del cliente | Personal | Viaja en búsquedas y en el escaneo del QR del comercio. No se guarda, y los logs la redactan (`lat`, `lng`) |
| `assistant_queries.question`, `.answer` | Personal | Se borran a los 30 días; las procesa un proveedor externo (Groq) |
| Reseñas y fotos | Pública | Se muestran con el nombre de pila del autor |

## Cambios pendientes de migración (0003)

Esta es la propuesta. Se genera con `npm run db:generate -- --name mvp_definitions` desde el esquema TS editado y se aplica con `npm run db:migrate`, **cada paso con el permiso del equipo**. Nunca `drizzle-kit push`.

- **Base afectada:** hoy, solo la local de Docker.
- **Reversión:** con una migración nueva.
- **Datos que se pierden:** ninguno, porque las columnas que se eliminan no tienen datos en el seed actual.

| Tabla | Cambio | Origen |
|---|---|---|
| `rewards` | DROP `type`, `discount_percent`, `daily_limit` y sus CHECK; `menu_item_id` NOT NULL; DROP del enum `reward_type` | RN-26 |
| `redemptions` | ADD `stamp_cost smallint NOT NULL` con CHECK > 0; ADD `cancelled_at`; ADD el valor `cancelled` a `redemption_status`; UNIQUE parcial `(customer_id, merchant_id) WHERE status = 'pending'`; `UNIQUE (id, customer_id, merchant_id)` para la FK compuesta de `stamps` | RN-07, RN-09 |
| `stamps` | ADD `voided_at`; FK compuesta `(redemption_id, customer_id, merchant_id)`; `ix_stamps_balance` parcial con `redemption_id IS NULL AND voided_at IS NULL` | RN-25, RN-09 |
| `visits` | `staff_id` NOT NULL; CHECK `voided = (voided_at IS NOT NULL AND voided_by IS NOT NULL)` | RN-08, RN-25 |
| `stamp_programs` | CHECK `expiration_days BETWEEN 30 AND 365` | RN-06 |
| `reviews` | `food`, `service`, `ambience`, `cleanliness`, `value_for_money`, `meal_time`, `service_mode` y `would_return` pasan a nullable; CHECK de `body` entre 80 y 2000; ADD `hidden_at`, `hidden_by` (FK users), `hidden_reason`, `deleted_at`; HNSW parcial `WHERE status = 'published' AND deleted_at IS NULL` | RN-13, RN-16 |
| `review_flags` | CHECK `(status = 'open') = (resolved_at IS NULL AND resolved_by IS NULL)` | RN-16 |
| `reviews` (bis) | CHECK `(status = 'hidden') = (hidden_at IS NOT NULL AND hidden_by IS NOT NULL)` | RN-16 |
| `redemptions` (bis) | CHECK `(status = 'cancelled') = (cancelled_at IS NOT NULL)` | RN-07 |
| `stamps` (bis) | CHECK `NOT (voided_at IS NOT NULL AND redemption_id IS NOT NULL)`: un sello anulado no figura consumido | RN-25 |
| `merchants`, `menu_items` (bis) | CHECK `score_sum BETWEEN review_count AND review_count * 5` | RN-14 |
| `merchants`, `menu_items` | DROP `average_score_cache` y su CHECK; ADD `score_sum integer NOT NULL DEFAULT 0` con CHECK ≥ 0 | RN-14 |
| `menu_items` | ADD `archived_at` | RN-26 |
| `users` | ADD `deactivated_at`, `terms_accepted_at` | RN-23, RNF-09 |
| `opening_hours` | CHECK `opens_at <> closes_at OR (opens_at = '00:00' AND closes_at = '00:00')` | RN-41 |
| `idempotency_keys` | PK `(user_id, route, key)`; ADD `request_hash text NOT NULL` | — |

**Lo que garantiza el servicio, sin cambio de esquema:**
- miembros que no operan en su propio comercio (RN-08);
- vencimiento de los canjes al leer o escribir (RN-07);
- purga de tokens QR, de consultas al asistente y de claves de idempotencia;
- franjas sin superposición (RN-41);
- recompensas desactivadas al archivar su producto;
- programa de sellos creado en el alta (RN-20).

**A verificar al generar la migración:**
- `ALTER TYPE redemption_status ADD VALUE 'cancelled'` corre dentro de la transacción de la migración, pero el valor nuevo no se puede usar en esa misma transacción. Ningún índice ni CHECK de la 0003 lo usa.
- Pasar `visits.staff_id` a NOT NULL, y agregar `redemptions.stamp_cost` NOT NULL sin default, exige que no haya filas en esas tablas o que se completen antes. El seed actual no tiene visitas ni canjes. Si el seed de demo se carga antes de la 0003, la migración tiene que completar los valores en el mismo paso.
