# Plan: Canje en la web

Fecha: 2026-12-12 · Issue: #82 (spec #23, ticket 10.4) · Rama: `feat/82-canje-en-la-web` · Estado: Implementado y evaluado; listo para PR

## Contexto
Con la Spec 5 completa en `develop` (`#57`, `#58`, `#59`) y `#81` (`10.3 · Mis sellos`) ya mergeado, toda la API de canjes del cliente y los contratos Zod compartidos ya existen y están probados (no hacen falta cambios en `apps/api/` ni en `packages/shared/`):
- **`POST /api/v1/me/redemptions`** (`createRedemptionRequestSchema` `{ rewardId }`, header opcional `Idempotency-Key`, responde `201` `redemptionResponseSchema`): requiere cliente con email verificado (`RN-22`, `RN-27`), tope de 5 pedidos por hora (`RNF-08`), un pendiente por comercio (`RN-07`).
- **`GET /api/v1/me/redemptions`** (`customerRedemptionsQuerySchema` con filtros opcionales `merchantId`, `status`, `cursor`, `limit`, responde `200` `customerRedemptionsListResponseSchema`): permite al cliente ver sus canjes (incluye pendientes activos y entregados; la API marca vencidos al leer por `RN-07`).
- **`GET /api/v1/me/redemptions/:redemptionId`** (responde `200` `redemptionResponseSchema`, `404` si no existe o es ajeno): devuelve el estado vigente (`pending`, `delivered`, `expired`, `cancelled`) y vence al leer (`RN-07`).
- **`POST /api/v1/me/redemptions/:redemptionId/cancel`** (responde `200` `redemptionResponseSchema`): requiere cliente verificado (`RN-22`), cancela el pendiente vigente y conserva todos los sellos (`RN-07`).

Tableros de referencia en `docs/screens.md` › **HU-09 — Canjear una recompensa**:
- `04c-carton-completo-mobile` (inicio del canje desde el cartón en `/mis-sellos`);
- `04d-canje-mobile` (código grande de 6 dígitos `"482 913"`, cuenta regresiva `"Vence en 14:32"`, banner `orange-soft` y botón destructivo `"Cancelar canje"`);
- `04e-canjeado-mobile` (recompensa entregada: banner de éxito, cartón actualizado y sección `"Canjes"` con historial entregado);
- estados sin diseño en el artefacto: canje vencido, canje cancelado (por el cliente o por otra regla `RN-08`/`RN-24`) y confirmación antes de cancelar — se resuelven con `<ResultScreen>` y `<Dialog>` del sistema de diseño (`docs/design.md`).

Queda **fuera** de este ticket:
- Modo caja del comercio (`#87 · 11.3`).
- Cambios en `apps/api/`, `packages/shared/` o en `AppShell`/`destinations.ts`.
- Reseñas desde visitas o canjes (`#83`).

## Decisiones (para objetar al revisar)
1. **Ruta privada `/canjes/[redemptionId]` y punto de entrada desde `/mis-sellos`.**
   - Agregar `redemptionPath(redemptionId)` (`/canjes/<id>`) en `apps/web/src/lib/routes.ts` (+ `routes.test.ts`).
   - Crear `apps/web/app/canjes/[redemptionId]/page.tsx` con `metadata` privada (`title: 'Canje · Cartio'`, `robots: { index: false }`) envolviendo `<RedemptionScreen redemptionId={...} />` dentro de `<RequireSession>` en la columna centrada de cliente (`max-w-120`).
   - Mantener la ruta dentro del `AppShell` estándar (como las pantallas de segundo nivel con encabezado `"←"` de `docs/screens.md:44`), sin tocar `destinations.ts` ni las barras de navegación.
   - Antes de consultar la API, validar `redemptionId` con `redemptionItemParamsSchema` (si el parámetro no es un UUID válido, mostrar estado `"No encontramos este canje"` sin llamar a la API) y validar `profile.role === 'customer'` (`RN-27`).
2. **Mensajes de error de canjes en `apps/web/src/lib/api/error-messages.ts`.**
   - Incorporar los códigos emitidos por `redemptions.controller.ts`: `merchant_inactive`, `reward_inactive`, `member_cannot_redeem`, `pending_redemption_exists`, `insufficient_stamps`, `redemption_expired`, `redemption_already_delivered` y `redemption_already_cancelled`, todos en español rioplatense con voseo.
3. **Pedido y reanudación de canjes desde `StampCard` y `MyStampsScreen` (`04c-carton-completo-mobile`).**
   - `MyStampsScreen` consulta también `GET /me/redemptions?status=pending&limit=50` (solo para `isCustomer`, con `usePendingRedemptions`) para mapear si cada comercio ya tiene un canje pendiente activo.
   - En `StampCard` (agregando props opcionales para no romper usos de solo lectura):
     - Si el comercio está activo y ya tiene un canje pendiente: muestra enlace `"Ver código de canje"` hacia `/canjes/<id>` (permite retomar tras recargar o volver atrás sin chocar con `409 pending_redemption_exists`).
     - Si no hay pendiente, el comercio está activo y hay recompensas alcanzables (`stampsNeeded === 0`):
       - con email verificado (`RN-22`): botón primario `"Canjear"` (con `<Gift />`) para la recompensa principal lista, botón secundario `"Canjear"` para otras recompensas listas en `"Otras recompensas"` (`RN-26`, cada uno con nombre accesible desambiguado `"Canjear <recompensa> en <comercio>"` respetando WCAG 2.5.3 Label in Name), y el texto de `04c-carton-completo-mobile`: *"Pedí el canje cuando estés en el comercio: el código dura 15 minutos. Los sellos se descuentan recién cuando la caja lo entrega."*
       - sin email verificado (`RN-22`): texto aclaratorio *"Verificá tu email para canjear recompensas."* sin acción rota.
   - Al pedir un canje (`POST /me/redemptions` vía `useRequestRedemption`):
     - envía `Idempotency-Key` (reutilizando la misma clave ante reintentos manuales por fallo transitorio de red/5xx y protegiendo contra doble toque sincrónico para `RNF-08`);
     - al responder `201`, precarga la caché de `['redemptions', 'detail', id]`, invalida `['redemptions', 'pending']` y `['stamp-cards']`, y navega a `/canjes/<id>`;
     - ante error (`409`/`403`/`429`/`5xx`), muestra `<Banner tone="error">` en ese cartón y, si hubo cambio de estado en servidor (`pending_redemption_exists`, `insufficient_stamps`, `merchant_inactive`, `reward_inactive`), refresca cartones y pendientes.
4. **Pantalla de código grande, cuenta regresiva, polling y anuncios accesibles (`04d-canje-mobile` y `04e-canjeado-mobile`).**
   - **Código grande (`docs/screens.md:129`):** helper puro `formatRedemptionCode("482913")` → `"482 913"`, renderizado en `font-mono text-[2.5rem] leading-none font-bold tracking-widest tabular-nums` dentro de una caja `bg-paper border-3 border-ink rounded-lg shadow-lg`, con `aria-label` dígito por dígito (`"Código de canje: 4 8 2, 9 1 3"`) para lectores de pantalla.
   - **Tiempo restante:** cuenta regresiva `MM:SS` (`"14:32"`) calculada desde `expiresAt` cada 1 s con limpieza en `useEffect`. Nunca anuncia cada segundo en una live region (evita spam); usa una región `role="status"` que anuncia el hito del último minuto (*"Falta menos de un minuto para que venza el código de canje."*, silenciada mientras el diálogo deja el fondo `inert`), mientras `Banner` y `ResultScreen` anuncian las transiciones de estado (`delivered`, `expired`, `cancelled`).
   - **Actualización automática de estado:** `useRedemption(redemptionId)` hace polling cada **3 s** mientras `status === 'pending'` (pausado automáticamente si la pestaña está oculta) y dispara un `refetch` inmediato al llegar el contador a `00:00` (para que la API marque `expired` por `RN-07`), mostrando `"Actualizar estado"` si el contador llegó a cero o falló el refresco.
   - **Estado `delivered` (`04e-canjeado-mobile`):** invalida `stamp-cards` y `redemptions/pending`, mueve el foco al `<h1>` si la transición ocurrió en vivo, muestra `<Banner tone="success" title="Canje entregado.">Disfrutá tu <recompensa>.</Banner>`, el `<StampCard>` actualizado del comercio (con título `"Cartón nuevo"` y nota *"Empezás de nuevo con tu próxima visita."* si el saldo quedó en `0`), la sección `<h2>Canjes</h2>` con el historial de canjes entregados del comercio en hora de Argentina (`RN-40`) y badge `"Entregado"`, y botón `"Volver a Mis sellos"`.
   - **Estado `expired`:** `<ResultScreen tone="notice" icon={Clock} eyebrow="Aviso · código vencido" title="Este código venció">` con explicación de que no se perdieron sellos, acción primaria `"Pedir canje nuevo"` (si `emailVerified`) y enlace `"Volver a Mis sellos"`.
   - **Estado `cancelled`:** `<ResultScreen tone="notice" icon={XCircle} eyebrow="Aviso · canje cancelado" title="Canje cancelado">` distinguiendo si lo canceló el propio cliente en esta sesión o si se canceló por otra regla (`RN-08`/`RN-24`), con botón `"Volver a Mis sellos"`.
5. **Cancelación con diálogo de confirmación accesible (`Dialog`).**
   - El botón destructivo a todo el ancho `"Cancelar canje"` (con la nota *"Si lo cancelás o vence, no perdés ningún sello."*) abre el `<Dialog>` existente de `src/components/ui/dialog.tsx` (`"¿Cancelar este canje?"`), poniendo la acción segura (`"Seguir con el código"`) como botón secundario con `autoFocus` y `"Cancelar canje"` (`variant="destructive"`, `loading` durante el pedido).
   - Al confirmar, invoca `POST /me/redemptions/:id/cancel` (`useCancelRedemption`):
     - `200`: actualiza la caché `['redemptions', 'detail', id]` al estado `cancelled`, invalida `['redemptions', 'pending']` y `['stamp-cards']` y cierra el diálogo;
     - `409` (`redemption_already_delivered`, `redemption_expired`, `redemption_already_cancelled`): cierra el diálogo y refresca `GET /me/redemptions/:id` para reflejar el estado real del servidor;
     - otros errores: muestra `<Banner tone="error">` dentro del diálogo para reintentar sin perder la pantalla del código.

## Diseño
```
apps/web/
├── app/
│   └── canjes/
│       └── [redemptionId]/
│           └── page.tsx                             # metadata noindex + <RequireSession><RedemptionScreen /></RequireSession>
└── src/
    ├── lib/
    │   ├── routes.ts                                # + redemptionPath(id) (+ routes.test.ts)
    │   ├── api/
    │   │   ├── error-messages.ts                    # + 8 códigos de error de redemptions (+ error-messages.test.ts)
    │   └── redemptions/
    │       ├── format-redemption.ts                 # formatRedemptionCode, redemptionCodeAriaLabel, computeRemainingSeconds, formatRemainingTime, formatDeliveredDate (RN-40), createRedemptionIdempotencyKey
    │       ├── format-redemption.test.ts
    │       ├── use-redemptions.ts                   # usePendingRedemptions, useMerchantDeliveredRedemptions, useRedemption (polling 3s), useRequestRedemption (Idempotency-Key), useCancelRedemption
    │       └── use-redemptions.test.tsx
    └── components/
        ├── stamps/
        │   ├── stamp-card.tsx                       # + props opcionales para "Canjear", "Ver código de canje", título, RN-22 y error inline
        │   ├── stamp-card.test.tsx                  # + cobertura de botones "Canjear", múltiples recompensas, pendiente y RN-22 + axe
        │   ├── my-stamps-screen.tsx                 # integra usePendingRedemptions + useRequestRedemption y navegación a /canjes/[id]
        │   └── my-stamps-screen.test.tsx            # + flujo pedir canje, retomar pendiente y manejo de errores + axe
        └── redemptions/
            ├── redemption-header.tsx                # encabezado "← Canje" / "← Mis sellos" reutilizando BackLink
            ├── redemption-code-box.tsx              # código grande "482 913" (40px mono), cuenta regresiva y aria-label por dígito
            ├── redemption-pending-view.tsx          # 04d-canje-mobile: código, banner info, diálogo confirmar cancelación y anuncio del último minuto
            ├── redemption-delivered-view.tsx        # 04e-canjeado-mobile: banner éxito, cartón actualizado y sección "Canjes"
            ├── redemption-screen.tsx                # pantalla /canjes/[id]: orquesta carga, 404, RN-27, pending, delivered, expired y cancelled
            └── redemption-screen.test.tsx           # tests MSW: código + countdown, polling → delivered (04e) + anuncio, expiración → expired + anuncio, cancelación + diálogo + 409 carrera, RN-22, RN-27, RNF-08, 404 y axe
```

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde)

### Fase 1 — Rutas, mensajes de error, utilidades de formato y hooks de canjes
- Agregar `redemptionPath` en `routes.ts` (+ `routes.test.ts`) y los 8 códigos de error de `redemptions` en `error-messages.ts` (+ `error-messages.test.ts`).
- Implementar `format-redemption.ts` + `format-redemption.test.ts` (grupos `"482 913"`, `aria-label` dígito por dígito, cuenta regresiva `MM:SS`, fechas ART `RN-40`).
- Implementar `use-redemptions.ts` + `use-redemptions.test.tsx` (MSW: listado de pendientes, entregados por comercio, detalle con polling solo en `pending`, pedido con `Idempotency-Key` e invalidación de caché, cancelación e invalidación).

### Fase 2 — Integración en `StampCard` / `MyStampsScreen` y pantalla `/canjes/[redemptionId]`
- Extender `StampCard` y `MyStampsScreen` para iniciar canjes (`POST /me/redemptions`), retomar un canje pendiente (`"Ver código de canje"`), respetar `RN-22`/`RN-24`/`RN-26` y mostrar errores traducidos.
- Implementar `redemption-code-box.tsx`, `redemption-delivered-view.tsx`, `redemption-screen.tsx` y `apps/web/app/canjes/[redemptionId]/page.tsx` cubriendo `04d-canje-mobile`, `04e-canjeado-mobile`, vencimiento (`RN-07`), cancelación con diálogo accesible, actualización por polling/refetch y anuncios accesibles (`role="status"`).

### Fase 3 — Tests de comportamiento, accesibilidad, documentación y verificación
- Completar tests unitarios y de integración con MSW y `expectNoAxeViolations` en `stamp-card.test.tsx`, `my-stamps-screen.test.tsx` y `redemption-screen.test.tsx` (incluyendo fake timers / avance controlado para cuenta regresiva y transición a `delivered` y `expired`, cancelación confirmada y cancelada, error `409` concurrente, `RN-22`, `RN-27` y `404`).
- Actualizar `CHANGELOG.md` y `docs/screens.md` (marcar `#82` implementado / nota en `HU-09` si corresponde).
- Correr `npm test -w apps/web`, `npm run typecheck`, `npm run lint` y `npm run build -w apps/web`.

## Verificación
- `npm test -w apps/web`, `npm run typecheck`, `npm run lint` y `npm run build -w apps/web` en verde.
- Revisión manual opcional en `npm run dev` en 375 px y escritorio: pedir canje desde `/mis-sellos`, ver el código grande y la cuenta regresiva en `/canjes/<id>`, probar cancelación con diálogo y entrega desde la API viendo el paso automático a `04e-canjeado-mobile`.
