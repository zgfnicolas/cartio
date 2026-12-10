# Plan: ficha del comercio con menú y horarios

Fecha: 2026-12-09 · Issue: #76 (spec #22, ticket 9.2) · Rama: `feat/76-ficha-menu-y-horarios` · Estado: Implementado; pendiente de revisión y commit

## Contexto
Los bloqueos ya están resueltos: #70 dejó los componentes del sistema de diseño (`Card`, `Badge`, `Button`, `Skeleton`) y #71 dejó el cliente HTTP tipado (`apiClient`, `ApiError`, `errorMessage`).

Lo que ya existe en la API y en `@cartio/shared`:
- **Perfil público (`GET /api/v1/merchants/:slug`):** validado con `merchantProfileResponseSchema` (`id`, `slug`, `name`, `typeSlug`, `description`, `address`, `location`, `phone`, `whatsapp`, `socialLinks`, `priceRange`, `services`, `paymentMethods`, `logoUrl`, `coverUrl`, `openingHours`, `averageScore`, `reviewCount`, `isNew`, `openNow`). Devuelve `404 not_found` si no existe o está desactivado (`RN-24`).
- **Menú público (`GET /api/v1/merchants/:slug/menu`):** validado con `menuResponseSchema` (`merchantId`, `slug`, `categories[]` con `id`, `name`, `sortOrder` e `items[]` con `id`, `categoryId`, `name`, `description`, `priceCents`, `photoUrl`, `tags`, `available`, `sortOrder`, `averageScore`, `reviewCount`, `isNew`). La API ya excluye los productos archivados y ordena por `sortOrder`.
- **Metadatos en el servidor (ADR 0013):** `generateMetadata` de `/comercios/[slug]` valida el `slug` con `merchantSlugSchema`, pide el perfil directo a `API_ORIGIN` con `X-Proxy-Secret`, tope de `2 s`, caché de `1 h` (`next: { revalidate: 3600 }`) y respaldo genérico ante cualquier fallo o timeout.

Queda **fuera** de este ticket:
- Reseñas en la ficha (#77).
- Botón de favorito en la ficha (#78).
- Mapa y "Cómo llegar" (spec de mapa, #95).
- Cualquier edición sobre `app/page.tsx` (propiedad de #75) para evitar conflictos de merge.

## Decisiones (para objetar al revisar)
1. **Ruta `/comercios/[slug]` (`app/comercios/[slug]/page.tsx`).**
   - Server Component que valida `slug` con `merchantSlugSchema.safeParse(slug)`. Si es inválido, llama a `notFound()` sin ir a la API (ADR 0013).
   - `generateMetadata` delega en una función pura testeable (`src/lib/merchant-profile/metadata.ts`): valida `slug`, consulta `${API_ORIGIN}/api/v1/merchants/${encodeURIComponent(slug)}` con `X-Proxy-Secret` (si existe), `AbortSignal.timeout(2_000)` y `next: { revalidate: 3600 }`, valida el JSON con `merchantProfileResponseSchema` y devuelve `title`, `description` y `openGraph` (con `coverUrl` si existe, sin `next/og`). Ante slug inválido, falta de `API_ORIGIN`, timeout, error de red o respuesta no-200, devuelve metadatos genéricos de Cartio.
2. **Todos los datos visibles se piden desde el navegador (ADR 0013, RNF-10).**
   - Dos hooks de TanStack Query disparados en paralelo para minimizar la latencia de carga (RNF-03):
     - `useMerchantProfile(slug)` → `GET /merchants/:slug` (`merchantProfileResponseSchema`).
     - `useMerchantMenu(slug)` → `GET /merchants/:slug/menu` (`menuResponseSchema`).
   - En ambos, si la API responde `404` (`ApiError` con `status === 404`), no se reintenta.
3. **Comercio inexistente o desactivado (`RN-24`).**
   - Si el perfil devuelve `404`, la ficha muestra un estado claro `"No encontramos este comercio"` con explicación breve y enlace `"Volver al inicio"` (`/`).
4. **Etiquetas y formateadores propios del módulo (`src/lib/merchant-profile/format.ts`).**
   - Mapeo en español rioplatense para `services` (`Para llevar`, `Delivery`, `Wi-Fi`, `Mesas afuera`, `Accesible`, `Estacionamiento`) y `paymentMethods` (`Efectivo`, `Débito`, `Crédito`, `Transferencia o QR`) según `docs/data_model.md`, reutilizando `MERCHANT_TYPE_LABELS`, `MENU_ITEM_TAG_LABELS`, `formatPriceRange` y `formatPriceRangeLabel` de `src/lib/merchant-labels.ts` (#75 ya en `develop`). Suma días de la semana (`Domingo` a `Sábado`, con `"24 hs"` para `00:00`–`00:00` y `"Cerrado"` para días sin franjas; `RN-41`), precios desde `priceCents` en pesos argentinos (`$ 4.500` / `$ 4.500,50`) y sanitización de enlaces de WhatsApp (`https://wa.me/<dígitos>`) y teléfono (`tel:`).
5. **Menú por categorías con agotados tachados.**
   - Cada categoría se muestra como sección con `<h3>` (dentro de la sección `<h2>Menú</h2>`) ordenada por `sortOrder`.
   - Productos con `available === false` muestran el nombre tachado (`line-through`) y un `Badge` `"Agotado"` (nunca solo color ni solo tachado).
   - Cada producto muestra precio, descripción (si tiene), foto (`loading="lazy"`), etiquetas (`Badge variant="tag"`) y Puntuación con estrella `fill-mustard` o `"Nuevo"` (`RN-14`).
   - Si el comercio no tiene categorías/productos publicados, se muestra un aviso limpio `"Este comercio todavía no cargó su menú"`.
6. **Rendimiento (RNF-03, LCP < 2,5 s) y accesibilidad (RNF-05).**
   - Portada `aspect-16/9` con `loading="eager"` y `fetchPriority="high"`; fotos de platos debajo del pliegue con `loading="lazy"` y tamaño reservado (`size-20` / `aspect-square`) para evitar CLS.
   - Tokens estrictos de `docs/design.md`: estrella en `fill-mustard`, sin transparencias (`opacity-*`), sin `outline-none`, `role="status" aria-busy="true"` con `<span className="sr-only">` en el esqueleto.
   - La medición manual de Lighthouse móvil (LCP) se anota en el cuerpo del PR.
7. **Sin dependencias nuevas ni cambios en la API ni en `packages/shared`.**

## Diseño
```
apps/web/
├── app/
│   └── comercios/[slug]/
│       └── page.tsx                              # Server Component: valida slug, generateMetadata y monta <MerchantProfileScreen />
└── src/
    ├── lib/
    │   └── merchant-profile/
    │       ├── format.ts                         # etiquetas (servicios, pagos, días, tipos, tags), precio ARS, horarios y contactos
    │       ├── format.test.ts
    │       ├── metadata.ts                       # buildMerchantMetadata(slug, deps) — 2 s, 1 h, X-Proxy-Secret, fallback genérico
    │       ├── metadata.test.ts
    │       ├── use-merchant-profile.ts           # merchantProfileKeys + useMerchantProfile + useMerchantMenu
    │       └── use-merchant-profile.test.tsx
    └── components/
        └── merchant-profile/
            ├── merchant-profile-skeleton.tsx     # esqueleto con la forma final y sr-only
            ├── merchant-hours-list.tsx           # grilla de horarios por día (RN-41)
            ├── merchant-menu-section.tsx         # menú por categorías, agotados tachados y RN-14
            ├── merchant-profile-screen.tsx       # pantalla completa: cabecera, info, contactos, servicios, pagos, horarios, menú, 404 y error
            └── merchant-profile-screen.test.tsx  # integración con MSW + axe
```

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde)

### Fase 1 — Formateadores, `generateMetadata` y hooks de datos
- `src/lib/merchant-profile/format.ts` + `format.test.ts`: precios ARS desde centavos, agrupación de horarios (`0..6`, `24 hs`, noches que cruzan medianoche `RN-41`), etiquetas de servicios/pagos/tipos/tags, enlaces de teléfono y WhatsApp.
- `src/lib/merchant-profile/metadata.ts` + `metadata.test.ts`: validación de `slug` con `merchantSlugSchema`, `encodeURIComponent`, header `X-Proxy-Secret`, timeout `2_000 ms`, `revalidate: 3600`, Open Graph con `coverUrl` y fallback genérico ante slug inválido, 404, 500, timeout o JSON inválido.
- `src/lib/merchant-profile/use-merchant-profile.ts` + `use-merchant-profile.test.tsx`: `useMerchantProfile` y `useMerchantMenu` con MSW (éxito, `404` y `500`).

### Fase 2 — Componentes de la ficha y menú
- `merchant-profile-skeleton.tsx`: esqueleto con `role="status" aria-busy="true"` y `<span className="sr-only">Cargando comercio…</span>`.
- `merchant-hours-list.tsx`: listado semántico (`<dl>`) de los 7 días con franjas o `"Cerrado"`.
- `merchant-menu-section.tsx`: categorías ordenadas por `sortOrder`, productos con precio, foto diferida, etiquetas, Puntuación/`"Nuevo"` (`RN-14`) y productos agotados tachados (`line-through`) con `Badge` `"Agotado"`.
- `merchant-profile-screen.tsx`: portada (`fetchPriority="high"`), logo, `h1`, Puntuación/`"Nuevo"`, precio, `"Abierto ahora"`/`"Cerrado"`, descripción, dirección, contactos, servicios, medios de pago, horarios, menú, estado `"No encontramos este comercio"` para `404` (`RN-24`) y estado de error con `"Reintentar"`.

### Fase 3 — Ruta `/comercios/[slug]` y tests de integración + axe
- `apps/web/app/comercios/[slug]/page.tsx`: valida `slug` (si falla → `notFound()`), exporta `generateMetadata` y renderiza `<MerchantProfileScreen slug={slug} />`.
- Ajuste en `src/components/ui/button.test.tsx` y `src/components/ui/card.test.tsx`: pasar `<a href="/comercios/el-bodegon">` a `<Link>` porque ahora `/comercios/[slug]` es una ruta real de Next.js (`@next/next/no-html-link-for-pages`).
- `merchant-profile-screen.test.tsx` (Testing Library + MSW + `axe-core`):
  - carga completa con portada, datos, horarios, servicios, medios de pago, contactos y menú por categorías + axe;
  - producto agotado tachado con badge `"Agotado"` y producto con Puntuación vs `"Nuevo"` (`rn14`);
  - comercio inexistente o desactivado (`404`) muestra `"No encontramos este comercio"` y enlace a `/` (`rn24`) + axe;
  - estado de carga (`MerchantProfileSkeleton`) + axe;
  - error de red/500 con `"Reintentar"`.

### Fase 4 — Documentación, `/evaluate` y cierre
- Actualizar `apps/web/README.md` (ruta `comercios/[slug]/`, `components/merchant-profile/` y `lib/merchant-profile/`) y `CHANGELOG.md` (`[Sin publicar]`).
- Correr `npm test -w apps/web`, `npm run typecheck -w apps/web`, `npm run lint` y `npm run build -w apps/web`.
- Correr `/evaluate` antes del PR y resolver hallazgos dentro del alcance de #76.
- Commit, push y PR hacia `develop` (con permiso) con `Closes #76`, `Refs: RN-14, RN-24, RN-41, RNF-03` y nota de medición de LCP.

## Verificación
- `npm test -w apps/web`, `npm run lint`, `npm run typecheck` y `npm run build -w apps/web` en verde.
- Revisión manual con `npm run dev` y API levantada:
  - abrir `/comercios/<slug-activo>` y revisar imágenes, horarios, servicios, medios de pago, contactos y menú (incluyendo agotados tachados);
  - abrir `/comercios/no-existe` y `/comercios/slug%20invalido` y comprobar `"No encontramos este comercio"` / 404;
  - inspeccionar `<title>`, `<meta name="description">` y `<meta property="og:*">` en el HTML devuelto por el servidor;
  - medir LCP móvil con Lighthouse para anotarlo en el PR (RNF-03).
