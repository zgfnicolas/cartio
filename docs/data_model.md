# Modelo de datos

La fuente de verdad del esquema son las migraciones de `apps/api/drizzle/`, generadas desde `apps/api/src/db/schema/`. Este documento explica lo que las migraciones no dicen: el significado de cada tabla, sus restricciones y qué pasa al borrar.

Convenciones:
- tablas, columnas, valores de enums y constraints en inglés (ADR 0009), con el nombre que fija [GLOSSARY.md](../GLOSSARY.md);
- snake_case en la base y camelCase en TypeScript con `casing: 'snake_case'`;
- identificadores UUID; fechas `timestamptz` en UTC; precios en centavos enteros (`*_cents`).

## Diagrama ER

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : tiene
  USERS ||--o{ MERCHANT_MEMBERS : "es miembro"
  MERCHANTS ||--o{ MERCHANT_MEMBERS : tiene
  MERCHANT_TYPES ||--o{ MERCHANTS : clasifica
  MERCHANTS ||--o{ OPENING_HOURS : tiene
  MERCHANTS ||--o{ MENU_CATEGORIES : tiene
  MENU_CATEGORIES ||--o{ MENU_ITEMS : agrupa
  MERCHANTS ||--|| STAMP_PROGRAMS : configura
  MERCHANTS ||--o{ REWARDS : ofrece
  USERS ||--o{ VISITS : "hace (cliente)"
  MERCHANTS ||--o{ VISITS : recibe
  VISITS ||--|| STAMPS : genera
  USERS ||--o{ REDEMPTIONS : pide
  REWARDS ||--o{ REDEMPTIONS : "se canjea en"
  REDEMPTIONS ||--o{ STAMPS : consume
  VISITS ||--o| REVIEWS : "se reseña en"
  REVIEWS ||--o{ REVIEW_MENU_ITEMS : detalla
  MENU_ITEMS ||--o{ REVIEW_MENU_ITEMS : "es reseñado en"
  REVIEWS ||--o{ REVIEW_PHOTOS : tiene
  REVIEWS ||--o| REVIEW_REPLIES : recibe
  REVIEWS ||--o{ REVIEW_FLAGS : recibe
  USERS ||--o{ ASSISTANT_QUERIES : hace
```

## Tablas

| Tabla | Término del glosario | Para qué |
|---|---|---|
| `users` | Usuario | Cuentas: email, hash de contraseña, nombre, rol global (`customer` o `admin`), email verificado, preferencias |
| `sessions` | — | Refresh tokens hasheados, con vencimiento y revocación |
| `verification_tokens` | — | Tokens de un solo uso para verificar el email y recuperar la contraseña (hasheados) |
| `merchant_types` | Tipo de comercio | Lista cerrada: restaurante, cafetería, heladería, comida rápida, panadería |
| `merchants` | Comercio | Perfil, ubicación (`geometry(Point, 4326)`), contacto, servicios, rango de precio y puntuación cacheada |
| `opening_hours` | Horario | Franjas de apertura por día de la semana |
| `merchant_members` | Miembro del comercio | Quién es dueño (`owner`) o empleado (`staff`) de cada comercio |
| `menu_categories`, `menu_items` | Categoría del menú, Producto | El menú; los productos llevan `embedding vector(384)` |
| `stamp_programs` | Programa de sellos | Vencimiento de los sellos de cada comercio |
| `rewards` | Recompensa | Qué se gana y con cuántos sellos |
| `qr_tokens` | Token QR | Tokens de los dos QR, de un solo uso |
| `visits` | Visita | La prueba de compra: habilita el sello y la reseña |
| `stamps` | Sello | Una fila por sello, con vencimiento y el canje que lo consumió |
| `redemptions` | Canje | Pedidos de recompensa y su estado |
| `reviews`, `review_menu_items`, `review_photos`, `review_replies` | Reseña, Respuesta a reseña | Reseñas verificadas y su detalle |
| `review_flags` | Denuncia | Cola de moderación |
| `favorites` | — | Comercios guardados por el cliente (deseable) |
| `assistant_queries` | Consulta al asistente | Registro de consultas al asistente, para el límite diario |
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
- **Extensiones:** la migración `0000_enable_extensions` habilita `postgis` y `vector` antes del esquema. Es una migración `--custom`, porque Drizzle no genera extensiones.
- **Tokens QR:** `ck_qr_tokens_max_ttl` impide guardar un token que viva más de 60 s (RN-03). El uso único lo garantiza el servicio con un `UPDATE ... WHERE used_at IS NULL` atómico, más `uq_visits_token_jti`.
- **Plato reseñado:** `review_menu_items.score` y `.comment` son el puntaje y el comentario de un plato dentro de una reseña. No son el puntaje ajustado (`adjustedScore`) ni la reseña en sí, que el glosario pide no llamar `score` ni `comment`.
- **Ubicación:** `merchants.location` lleva dos índices GIST: uno sobre `location` (consultas en grados, `&&` del mapa) y otro de expresión sobre `(location::geography)` (consultas en metros: RN-04, cerca tuyo).
- **Embeddings:** índice HNSW `vector_cosine_ops` en `menu_items`, `reviews` y `review_menu_items`.
- **Tipos de comercio:** `merchant_types.slug` en inglés (`restaurant`, `cafe`, `ice_cream_shop`, `fast_food`, `bakery`); `name` es el texto en español que se muestra.
- **Puntuación cacheada:** `average_score_cache` es el promedio simple de las reseñas publicadas, NULL con menos de 3 (RN-14). No es el puntaje ajustado de RN-15, que se calcula al consultar.

## Enums

| Enum | Valores |
|---|---|
| `user_role` | `customer`, `admin` |
| `merchant_role` | `owner`, `staff` |
| `verification_token_type` | `email_verification`, `password_reset` |
| `qr_token_type` | `customer` (método A), `merchant` (método B) |
| `visit_method` | `customer_shows`, `customer_scans` |
| `reward_type` | `menu_item` (producto gratis), `add_on` (extra), `discount` (porcentaje) |
| `redemption_status` | `pending`, `delivered`, `expired` |
| `review_status` | `published`, `hidden` |
| `meal_time` | `breakfast`, `lunch`, `afternoon_snack`, `dinner`, `late_night` |
| `service_mode` | `dine_in`, `takeaway`, `delivery` |
| `occasion` | `solo`, `couple`, `family`, `friends`, `work` |
| `wait_time` | `under_10`, `from_10_to_20`, `from_20_to_40`, `over_40` |
| `review_flag_status` | `open`, `accepted`, `rejected` |

Son `pgEnum`: agregar un valor es una migración simple; quitarlo o renombrarlo exige migrar los datos.

## Diccionario de las tablas centrales

### `visits`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| customer_id | UUID (FK users) | No | Quién visitó |
| merchant_id | UUID (FK merchants) | No | Dónde |
| method | ENUM | No | `customer_shows` (método A: el cliente muestra su QR) o `customer_scans` (método B: el cliente escanea el QR del local) |
| staff_id | UUID (FK users) | Sí | Empleado que confirmó o generó el QR. Nunca el mismo cliente (RN-08) |
| token_jti | UUID (FK qr_tokens, única) | No | El token QR que la probó: un token, una visita (RN-03) |
| business_date | DATE | No | Día de negocio de la visita, en hora de Argentina (RN-40). La llena el servicio con `BUSINESS_TZ`, sin valor por defecto. `UNIQUE (customer_id, merchant_id, business_date)` aplica RN-02 (`uq_visits_customer_merchant_business_date`) |
| created_at | TIMESTAMPTZ | No | Momento exacto, en UTC |
| voided | BOOLEAN | No | Un sello mal cargado se anula, no se borra |
| voided_by, voided_at, void_reason | UUID (FK users), TIMESTAMPTZ, TEXT | Sí | Quién la anuló, cuándo y por qué. `voided` es verdadero si y solo si `voided_at` tiene valor |

### `stamps`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| customer_id | UUID (FK users) | No | Dueño del sello |
| merchant_id | UUID (FK merchants) | No | Dónde vale |
| visit_id | UUID (FK visits, única) | No | La visita que lo generó (RN-01) |
| created_at | TIMESTAMPTZ | No | Cuándo se obtuvo |
| expires_at | TIMESTAMPTZ | No | `created_at` + `stamp_programs.expiration_days` (RN-06) |
| redemption_id | UUID (FK redemptions) | Sí | El canje entregado que lo consumió (RN-09); nulo si está disponible |

Saldo de un cliente en un comercio: sellos con `redemption_id` nulo y `expires_at` futuro. Índice en `(customer_id, merchant_id, expires_at)`.

### `redemptions`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| customer_id | UUID (FK users) | No | Quién canjea |
| reward_id | UUID (FK rewards) | No | Qué canjea |
| code | TEXT | No | Código que escanea o tipea el empleado |
| status | ENUM | No | `pending`, `delivered`, `expired` (RN-07) |
| created_at | TIMESTAMPTZ | No | Inicio; vence a los 15 min |
| delivered_by | UUID (FK users) | Sí | Empleado que lo entregó |
| delivered_at | TIMESTAMPTZ | Sí | Cuándo |

### `qr_tokens`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| jti | UUID | No | Identificador del token firmado |
| type | ENUM | No | `customer` (método A) o `merchant` (método B) |
| customer_id | UUID (FK users) | Sí | Para el tipo `customer` |
| merchant_id | UUID (FK merchants) | Sí | Para el tipo `merchant` |
| issued_by | UUID (FK users) | Sí | Empleado que generó el QR del local |
| expires_at | TIMESTAMPTZ | No | Emisión + 60 s (RN-03) |
| used_at | TIMESTAMPTZ | Sí | Se completa al usarlo; un token con valor se rechaza |
| used_by | UUID (FK users) | Sí | Quién lo usó |

### `reviews`

| Campo | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | UUID | No | Identificador |
| visit_id | UUID (FK visits, única) | No | La visita verificada (RN-10, RN-11) |
| customer_id, merchant_id | UUID | No | Copiados de la visita para consultar rápido |
| overall | SMALLINT 1–5 | No | Puntuación general |
| food, service, ambience, cleanliness, value_for_money | SMALLINT 1–5 | No | Puntuación por aspecto: comida, atención, ambiente, limpieza, precio-calidad |
| meal_time, service_mode, occasion | ENUM | No / No / Sí | Momento (desayuno…trasnoche); modalidad (salón, para llevar, delivery); ocasión (solo, pareja, familia…) |
| spend_per_person_cents | INTEGER | Sí | Gasto por persona estimado por el cliente |
| wait_time | ENUM | Sí | Espera: menos de 10, 10–20, 20–40, más de 40 min |
| tags | TEXT[] | No | De la lista cerrada de etiquetas de reseñas |
| title | TEXT | Sí | Hasta 80 caracteres |
| body | TEXT | No | Mínimo 80 caracteres |
| would_return | BOOLEAN | No | ¿Volvería? |
| status | ENUM | No | `published`, `hidden` (por moderación) |
| embedding | vector(384) | Sí | Para el asistente; se calcula al crear |
| created_at, edited_at | TIMESTAMPTZ | No / Sí | RN-13 |

## Políticas referenciales

| Relación | Al borrar el padre | Motivo |
|---|---|---|
| users → visits, stamps, redemptions, reviews | RESTRICT | Historial de fidelización y reseñas trazable |
| merchants → todo lo que cuelga | RESTRICT | Un comercio se desactiva (`active = false`), no se borra |
| menu_items → review_menu_items | RESTRICT | Un producto sale del menú con `available = false` |
| users → sessions, verification_tokens | CASCADE | Sin usuario, sus sesiones y tokens no tienen sentido |
| reviews → review_menu_items, review_photos, review_replies | CASCADE | Son partes de la reseña; solo se borran con ella |
| users → merchant_members | CASCADE | La membresía no tiene valor sin el usuario |
| users → favorites | CASCADE | La lista de favoritos es del usuario; sin él no se consulta |
| users → idempotency_keys | CASCADE | Son respuestas guardadas de sus pedidos; sin usuario no se reintentan |
| users → assistant_queries, review_flags, review_replies | RESTRICT | Registro de uso (RN-31) y de moderación |

## Datos sensibles

| Dato | Clasificación | Tratamiento |
|---|---|---|
| `users.email` | Personal | Visible solo para el propio usuario y el admin |
| `users.password_hash` | Credencial | argon2id; nunca sale de la API ni de los logs |
| `sessions`, `verification_tokens` | Credencial | Solo se guardan hasheados |
| Ubicación del cliente | Personal | Viaja en búsquedas y en el escaneo del QR del local; no se guarda |
| Reseñas | Pública | Se muestran con el nombre de pila del autor |
