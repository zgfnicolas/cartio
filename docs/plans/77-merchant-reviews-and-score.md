# Plan: reseñas y Puntuación en la ficha

Fecha: 2026-12-10 · Issue: #77 (spec #22, ticket 9.3) · Rama: `feat/77-resenas-y-puntuacion-en-ficha` · Estado: Implementado; pendiente de revisión y commit

## Contexto
#76 dejó armada la ficha pública del comercio en `/comercios/[slug]` (`MerchantProfileScreen`, `MerchantHoursList`, `MerchantMenuSection`, `src/lib/merchant-profile/`). La API pública de reseñas y los esquemas compartidos ya están disponibles:
- **Reseñas públicas (`GET /api/v1/merchants/:slug/reviews`):** paginación por cursor (`cursor`, `limit`, default 20), validada con `publicReviewListResponseSchema` (`{ items: PublicReview[], nextCursor: string | null }`), de la más nueva a la más vieja, sin sesión requerida (`HU-04`, `RN-16`, `RN-23`, `RN-24`).
- **Cada `PublicReview`:** `id`, `merchantId`, `authorName` (nombre de pila o `"Usuario dado de baja"`, `RN-23`), `overall` (`1..5`), puntajes opcionales (`food`, `service`, `ambience`, `cleanliness`, `valueForMoney`), contexto opcional (`mealTime`, `serviceMode`, `occasion`, `spendPerPersonCents`, `waitTime`, `wouldReturn`), `tags` (lista cerrada de `docs/data_model.md`), `title`, `body`, `items` (productos reseñados con `name`, `score`, `recommends`, `comment`, `tags`), `photos` (hasta 3, con `sortOrder` y `url`), `reply` (respuesta del dueño con `body`, `createdAt`, `editedAt`; `RN-18`), `createdAt` y `editedAt`.
- **Puntuación de productos en el menú (`RN-14`):** `MerchantMenuSection` ya recibe `averageScore`, `reviewCount` e `isNew` en cada producto del menú y muestra la Puntuación (`4,8 (10)`) o `"Nuevo"`. En este ticket reforzamos su presentación accesible (con `aria-label` claro) y su cobertura de tests dedicada.

Queda **fuera** de este ticket:
- Escribir, editar o borrar reseñas propias (spec de reseñas cliente, #83).
- Denunciar reseñas o responder como dueño (specs siguientes, #84).
- Favoritos en la ficha (#78).

## Decisiones (para objetar al revisar)
1. **Hook infinito para reseñas (`useMerchantReviews(slug)`).**
   - Vive en `src/lib/merchant-profile/use-merchant-reviews.ts`, compartiendo `merchantProfileKeys.reviews(slug)` definido en `use-merchant-profile.ts`.
   - Usa `useInfiniteQuery` contra `GET /merchants/${encodeURIComponent(slug)}/reviews` con `publicReviewListResponseSchema` y `getNextPageParam: (page) => page.nextCursor ?? undefined`.
   - Hereda la política de `createQueryClient()` (sin reintentar `ApiError`).
2. **Etiquetas de reseñas y fechas en hora de Argentina (`RN-40`).**
   - `src/lib/merchant-profile/review-format.ts`: mapas tipados (`satisfies Record<..., string>`) sin importar `zod` (tipos desde `@cartio/shared`):
     - `REVIEW_TAG_LABELS` alineado con `docs/data_model.md`: `friendly_staff` → `"Buena atención"`, `fast` → `"Rápido"`, `generous_portions` → `"Porciones abundantes"`, `good_value` → `"Buen precio"`, `nice_ambience` → `"Lindo ambiente"`, `family_friendly` → `"Ideal para ir en familia"`, `work_friendly` → `"Apto para trabajar"`.
     - `MEAL_TIME_LABELS`, `SERVICE_MODE_LABELS`, `OCCASION_LABELS`, `WAIT_TIME_LABELS` y etiquetas de sub-puntajes (`Comida`, `Atención`, `Ambiente`, `Limpieza`, `Precio-calidad`).
     - `formatReviewDate(iso)` con `Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'America/Argentina/Buenos_Aires' })` (`RN-40`).
3. **Tarjeta de reseña (`MerchantReviewCard`) con productos, fotos y respuesta del dueño.**
   - Cabecera: `authorName`, fecha formateada (`Editada` si `editedAt !== null`) y puntaje general (`overall` con estrella `fill-mustard` y `aria-label="Puntuación: X de 5"`).
   - Título opcional (`<h3>`) y cuerpo (`body`).
   - Etiquetas (`tags`) y datos de contexto presentes (`mealTime`, `serviceMode`, `occasion`, `waitTime`, `spendPerPersonCents` con `formatPriceArs`, `wouldReturn`) más desglose opcional de sub-puntajes si el autor los cargó.
   - **Productos reseñados (`items`):** bloque con cada producto (`name`, puntaje con `fill-mustard`, `"Recomendado"` / `"No recomendado"`, comentario opcional y etiquetas libres).
   - **Fotos (`photos`, ordenadas por `sortOrder`):** fila flexible de miniaturas cuadradas (`size-24`) con `loading="lazy"`; al tocar una foto se abre un `Dialog` de vista ampliada (con `DialogTitle` accesible y cierre con Escape/botón de 44 px).
   - **Respuesta del dueño (`reply`, `RN-18`):** bloque diferenciado en `bg-sunken` con borde `border-ink`, encabezado `"Respuesta del comercio"`, fecha (y `"Editada"` si corresponde) y el texto `reply.body`.
4. **Sección paginada (`MerchantReviewsSection`) en `MerchantProfileScreen`.**
   - Encabezado `<h2>Reseñas</h2>` con resumen de Puntuación del comercio (`4,7 (18 reseñas)`) o `"Nuevo"` (`RN-14`).
   - Botón `"Cargar más reseñas"` (`loading={isFetchingNextPage}`) cuando `hasNextPage` es `true`. Si falla una página siguiente (`isFetchNextPageError`), conserva las reseñas ya cargadas y muestra aviso inline con `"Reintentar"`.
   - Estado vacío (`"Todavía no hay reseñas para este comercio."`), esqueleto con `role="status" aria-busy="true"` y `<span className="sr-only">Cargando reseñas…</span>`, y estado de error inicial en `role="alert"` con mensaje traducido y `"Reintentar"`.
   - Se integra en `MerchantProfileScreen` debajo del menú; si `reviewsQuery` responde `404` (`RN-24`), la pantalla trata al comercio como no disponible igual que perfil/menú.
5. **Puntuación de cada producto en el menú (`MerchantMenuSection`).**
   - Se mantiene el criterio `RN-14` ya implementado en `MerchantMenuSection` (`!item.isNew && item.averageScore !== null` → `4,8 (10)` con `fill-mustard`, si no `"Nuevo"`), agregando `aria-label` descriptivo (`Puntuación: 4,8 sobre 5, 10 reseñas`) y tests unitarios dedicados (`merchant-menu-section.test.tsx`).
6. **Sin dependencias nuevas ni cambios en la API ni en `packages/shared`.**

## Diseño
```
apps/web/src/
├── lib/merchant-profile/
│   ├── use-merchant-profile.ts                # suma merchantProfileKeys.reviews(slug)
│   ├── review-format.ts                       # etiquetas de reseñas (docs/data_model.md) y fecha en hora Argentina (RN-40)
│   ├── review-format.test.ts
│   ├── use-merchant-reviews.ts                # useInfiniteQuery contra GET /merchants/:slug/reviews
│   └── use-merchant-reviews.test.tsx
└── components/merchant-profile/
    ├── merchant-menu-section.tsx              # + aria-label accesible en la Puntuación del producto (RN-14)
    ├── merchant-menu-section.test.tsx         # tests unitarios dedicados de Puntuación vs "Nuevo" y agotados
    ├── merchant-review-card.tsx               # tarjeta de reseña: autor, cuerpo, contexto, productos, fotos con Dialog y respuesta del dueño
    ├── merchant-reviews-section.tsx           # sección paginada, esqueleto, vacío y errores con reintento
    ├── merchant-reviews-section.test.tsx      # tests de integración con MSW + axe (fotos, productos, respuesta, paginación, vacío y error)
    ├── merchant-profile-screen.tsx            # monta <MerchantReviewsSection /> debajo del menú
    └── merchant-profile-screen.test.tsx       # actualiza handlers MSW e integra la verificación de reseñas en la ficha
```

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde)

### Fase 1 — Formateadores de reseñas y hook `useMerchantReviews`
- `review-format.ts` + `review-format.test.ts`: etiquetas de `tags`, `mealTime`, `serviceMode`, `occasion`, `waitTime`, sub-puntajes y `formatReviewDate` (`RN-40`).
- `use-merchant-reviews.ts` + `use-merchant-reviews.test.tsx`: carga inicial, paginación con `nextCursor`, `404` sin reintento (`createQueryClient()`) y `500` `ApiError`.

### Fase 2 — Tarjeta de reseña, sección paginada y refuerzo de Puntuación en menú
- `merchant-review-card.tsx`: autor (`RN-23`), fecha (`RN-40`), puntaje, cuerpo, etiquetas/contexto, sub-puntajes, productos reseñados, fotos ordenadas por `sortOrder` con `Dialog` ampliado y respuesta del dueño (`RN-18`).
- `merchant-reviews-section.tsx`: resumen `RN-14`, listado paginado con `"Cargar más reseñas"`, error inline en página siguiente, esqueleto con `sr-only`, estado vacío y error inicial.
- `merchant-menu-section.tsx` + `merchant-menu-section.test.tsx`: `aria-label` en Puntuación del producto y tests dedicados de `RN-14` (`averageScore` + `reviewCount` vs `"Nuevo"`), orden `sortOrder` y agotados tachados.

### Fase 3 — Integración en `MerchantProfileScreen` y tests + axe
- Montar `MerchantReviewsSection` en `MerchantProfileScreen` y propagar `404` (`RN-24`).
- `merchant-reviews-section.test.tsx` (Testing Library + MSW + `axe-core`):
  - reseña completa con productos reseñados, fotos (incluida apertura del `Dialog` ampliado + `axe` sobre `document.body`) y respuesta del dueño (`RN-18`);
  - paginación con `"Cargar más reseñas"` acumulando sin perder las anteriores;
  - error en página 2 manteniendo las reseñas ya cargadas + `"Reintentar"`;
  - estado vacío, esqueleto de carga + `axe` y error inicial en `role="alert"` + `"Reintentar"`.
- Actualizar `merchant-profile-screen.test.tsx` con handler de `/merchants/:slug/reviews` y verificación de la sección en la ficha.

### Fase 4 — Documentación, `/evaluate` y cierre
- Actualizar `apps/web/README.md` y `CHANGELOG.md` (`[Sin publicar]`).
- Correr `npm test -w apps/web`, `npm run typecheck -w apps/web`, `npm run lint` y `npm run build -w apps/web`.
- Correr `/evaluate`, resolver hallazgos dentro del alcance de #77, commitear, pushear y abrir PR hacia `develop` (con permiso) con `Closes #77` y `Refs: HU-04, RN-14, RN-18, RN-23, RN-40`.

## Verificación
- `npm test -w apps/web`, `npm run lint`, `npm run typecheck` y `npm run build -w apps/web` en verde.
- Revisión manual con `npm run dev` y API con seed:
  - abrir `/comercios/<slug-activo>` y verificar Puntuación de productos en el menú, reseñas con productos, fotos ampliables y respuesta del dueño;
  - probar `"Cargar más reseñas"` y un comercio sin reseñas para ver el estado vacío.
