# Plan · #47 — 3.6 · Listado de comercios con filtros

Issue: #47 · Spec: #16 · Rama: `feat/47-listado-de-comercios` (desde `origin/develop`) · PR hacia `develop` con `Closes #47`.

## Qué pide el ticket

- Un visitante, sin iniciar sesión, ve los comercios activos ordenados por **Puntaje ajustado** (RN-15), con C calculado por separado para comercios y productos.
- Filtros: tipo, abierto ahora, Puntuación mínima (que deja afuera a los "Nuevo"), rango de precio y etiquetas de producto.
- Paginación por cursor; `max-age` corto solo para pedidos sin sesión.
- Tests.

Historia (PRD, HU del listado): ve los comercios activos ordenados por Puntaje ajustado sin iniciar sesión, y combina los filtros. El orden por cercanía es de la spec 12 (mapa y cercanía): acá no entra.

## Lo que ya existe (no se rehace)

- **`merchants.score_sum` y `merchants.review_count`**, mantenidos por el servicio de reseñas (#60) en la misma transacción que publica la reseña. La **Puntuación** es `score_sum / review_count` y "Nuevo" es menos de 3 reseñas (RN-14). `menu_items` tiene las mismas columnas.
- **`menu_items.tags`** con la lista cerrada `menuItemTagSchema` (`gluten_free`, `vegan`, `vegetarian`, `spicy`, `lactose_free`), más `available` (agotado) y `archived_at` (salió del menú).
- **"Abierto ahora"**: `isOpenNow` y `wallClockAt` en `merchants-hours.rules.ts` (#45), con `BUSINESS_TZ`.
- **Tarjeta de comercio** de favoritos (#67): id, slug, nombre, tipo, dirección, precio, logo y portada, `averageScore`, `reviewCount`, `isNew` y `openNow`. `toScoreSummary` está hoy dentro de `merchants-favorites.service.ts`.
- **Política de caché** en `docs/sad.md`: `no-store` en todo pedido con sesión (`Authorization` o cookie); solo los listados, el mapa y las fichas públicas pueden llevar un `max-age` corto.
- No hay migraciones: todo lo que hace falta está en el esquema.

## Decisiones a confirmar

1. **Ruta:** `GET /api/v1/merchants`, pública. Parámetros de query, todos opcionales:
   - `type`: un tipo de comercio (`merchantTypeSchema`);
   - `openNow=true`;
   - `minScore`: Puntuación mínima de 1 a 5, en pasos de 0,5;
   - `priceRange`: uno o varios valores separados por coma (`priceRange=1,2`);
   - `tags`: una o varias etiquetas separadas por coma (`tags=vegan,gluten_free`);
   - `cursor` y `limit` (de 1 a 50, 20 por defecto).

   Las listas van separadas por coma y no con la clave repetida, para que el contrato sea simple y estable en OpenAPI. Un valor inválido o un parámetro desconocido responde `400 validation_failed`.
2. **Respuesta:** `{ items, nextCursor }`. Cada ítem es la tarjeta de favoritos sin `favoritedAt`: un esquema `merchantCardSchema` en `shared` que favoritos pasa a reutilizar. **El Puntaje ajustado no se expone**: es solo para ordenar, y lo que se muestra es la Puntuación (RN-14). Si querés verlo en la tarjeta, lo agrego.
3. **Puntaje ajustado (RN-15) calculado en SQL** en la misma consulta: `v/(v+m)·R + m/(v+m)·C`, con m = 5, que simplificado es `(score_sum + m·C) / (review_count + m)`.
   - **C de comercios** = Σ `score_sum` / Σ `review_count` de todos los comercios, tomado de la tabla `merchants` (sin mezclar productos). Si todavía no hay reseñas, C = 0 y todos empatan.
   - **C de productos** no se usa en este listado: la función pura `adjustedScore` queda en `merchants-score.rules.ts`, parametrizada por C, y el asistente (#99) la usa con el C de `menu_items`. Así se cumple "C por separado" sin calcular algo que nadie consume.
   - Los "Nuevo" entran en el orden con este puntaje (RN-15).
   - Desempate por `id` ascendente, para que el orden sea total.
4. **"Abierto ahora" en SQL** y no en memoria: si filtráramos después de paginar, las páginas saldrían cortas o vacías. El servidor calcula el día y el minuto de la semana en `BUSINESS_TZ` con `wallClockAt` y los pasa como parámetros a un `EXISTS` sobre `opening_hours` que replica la regla de minutos de la semana de `isOpenNow`: la cola nocturna de ayer (incluso de sábado a domingo), las 24 h y el cierre exclusivo. **Un test de paridad** recorre una grilla de horarios e instantes y verifica que el SQL y `isOpenNow` den lo mismo. El `openNow` de cada tarjeta se sigue calculando con `isOpenNow`, igual que en favoritos.
5. **Puntuación mínima:** `review_count >= 3 AND score_sum >= minScore · review_count` (sin división). Deja afuera a los "Nuevo" (RN-14).
6. **Etiquetas de producto:** el comercio entra si tiene **al menos un producto del menú que reúna todas las etiquetas pedidas** (`tags @> ARRAY[...]`), no archivado y sin importar si está agotado (agotado sigue en el menú, tachado). La alternativa es "cada etiqueta en algún producto distinto", pero "vegano y sin TACC" sirve más si es el mismo plato.
7. **Cursor:** opaco, en base64url, con `{ adjustedScore, id }` del último ítem, y keyset `(score < s) OR (score = s AND id > id)`. Si entre una página y la siguiente se publica una reseña y cambia C, el orden puede correrse un poco. Es aceptable para un listado y no duplica la consulta. Un cursor inválido o manipulado responde `400 invalid_cursor`.
8. **Caché:**
   - sin `Authorization` ni cookie → `Cache-Control: public, max-age=60`;
   - con sesión → `no-store` (la regla de `docs/sad.md`).

   60 segundos alcanza para absorber recargas y sigue siendo honesto con "abierto ahora". La respuesta lleva `Vary: Authorization, Cookie`.
9. **`toScoreSummary` se mueve** de `merchants-favorites.service.ts` a `merchants-score.rules.ts` junto a `adjustedScore`, sin cambiar su comportamiento. Favoritos lo importa de ahí.

## Fase 1 — Contratos y reglas puras · Estado: Terminada

- [x] `packages/shared/src/merchants-listing.ts` (y `index.ts`): `merchantCardSchema` (favoritos lo extiende con `favoritedAt`), `merchantListQuerySchema` (listas por coma, `minScore` en pasos de 0,5, `limit`) y `merchantListResponseSchema`, con tests.
- [x] `apps/api/src/modules/merchants/merchants-score.rules.ts`: `adjustedScore` y `toScoreSummary` (movida), con tests de RN-15 (sin reseñas da C; con muchas tiende a R; un "Nuevo" con 5 estrellas no le gana a un comercio con 200 reseñas de 4,6) y de RN-14.
- [x] Codificar y decodificar el cursor, con sus tests.
- [x] Verificación: tests, typecheck y lint.

## Fase 2 — Consulta, HTTP e integración · Estado: Terminada

- [x] `merchants-listing.repository.ts`: una sola consulta con un CTE para C, los filtros y el keyset; los horarios de la página se cargan en lote para calcular `openNow`.
- [x] `merchants-listing.service.ts`, `controller` y `routes`, con la caché de la decisión 8; composición en `app.ts` y `server.ts`; registro en `openapi.ts`, verificado por el test de `/api/docs`.
- [x] `apps/api/test/integration/merchant-listing.test.ts` con Testcontainers:
  - orden por Puntaje ajustado con "Nuevo" incluidos y desempate por id; un comercio desactivado nunca aparece;
  - cada filtro por separado y combinados;
  - abierto ahora con reloj inyectado, de madrugada con la nocturna de ayer y en el cierre exacto;
  - paridad entre el SQL de "abierto ahora" e `isOpenNow`;
  - paginación: recorrer todas las páginas sin repetidos ni faltantes, y un cursor inválido da 400;
  - caché: `public, max-age=60` sin sesión y `no-store` con `Authorization` o cookie;
  - validación: parámetros desconocidos o inválidos dan 400.
- [x] Verificación completa: `npm test`, typecheck, lint y build.

## Fase 3 — Documentación y cierre · Estado: Pendiente del commit

- [x] `docs/sad.md`: sección del listado (consulta, C, "abierto ahora" en SQL, cursor y caché).
- [x] `CHANGELOG.md`: entrada del #47.
- [x] Revisión manual con los checklists de `/evaluate` (la cuota de los subagentes sigue agotada).
- [ ] Commit, push y PR con `Closes #47`, cada uno con confirmación.

## Ajustes durante la implementación

- **Redondeo de la Puntuación:** `toScoreSummary` usaba `toFixed(1)`, que por la representación binaria puede bajar 4,35 a 4,3. Ahora redondea con la mitad hacia arriba desde enteros, así lo que se muestra coincide siempre con el filtro `minScore` del SQL (que compara `suma·20 ≥ (N·20 − 1)·cantidad`). Afecta también a favoritos, solo en esos bordes.
- **La caché pública se fija al responder 200:** el manejador de errores no toca `Cache-Control`, así que la ruta arranca con `no-store` y el controller pone `public, max-age=60` solo en el éxito sin sesión. Un `500` o un `400` nunca quedan cacheados.

## Fuera de alcance

- Orden y filtro por cercanía, y el mapa (spec 12).
- Búsqueda por texto.
- Caché en memoria del servidor: alcanza con `max-age` en la CDN de Vercel.
- Índices nuevos: con el volumen de la demo la consulta no los necesita. Si una medición lo pide, van en otro ticket con su migración.
- Pantallas de la web (spec 9).
