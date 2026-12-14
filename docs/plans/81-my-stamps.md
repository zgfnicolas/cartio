# Plan: Mis sellos (cartones e historial de visitas)

Fecha: 2026-12-12 · Issue: #81 (spec #23, ticket 10.3) · Rama: `feat/81-mis-sellos` · Estado: Implementado y evaluado; listo para PR

## Contexto
Los bloqueos ya están resueltos: `#70` y `#198` dejaron los componentes del sistema de diseño (`Card`, `Button`, `Badge`, `Skeleton`, `EmptyState`, `Banner`, `SegmentedTabs`), `#71` dejó `apiClient`, `#73` dejó `RequireSession` y `useCurrentUser`, y `#186` dejó `AppShell` con el destino `stamp-cards` (`/mis-sellos`) listo para encenderse en `#81`.

Lo que ya existe en la API y en `@cartio/shared` (sin cambios en backend ni en `packages/shared`):
- **Cartones del cliente (`GET /api/v1/me/stamp-cards`):**
  - requiere sesión (`authenticate`) y rol `customer` (`RN-27`); no requiere email verificado (es consulta de solo lectura; `AppShell` ya muestra el aviso de `RN-22` si falta verificar);
  - esquema `stampCardsResponseSchema` (`packages/shared/src/stamp-cards.ts`):
    - `items`: `{ merchant: { id, name, active }, balance, nextExpirationAt, rewards: [{ id, name, stampCost, stampsNeeded }] }[]`;
  - incluye cartones con `balance === 0` (sellos vencidos, canjeados o anulados) y comercios desactivados (`merchant.active === false`, `RN-24`).
- **Historial de visitas (`GET /api/v1/me/visits?cursor=...&limit=20`):**
  - requiere sesión (`authenticate`) y rol `customer` (`RN-27`);
  - esquemas `visitHistoryQuerySchema` y `customerVisitHistoryResponseSchema` (`packages/shared/src/visit-history.ts`):
    - `items`: `{ visitId, createdAt, businessDate, voided, merchant: { id, name } }[]`;
    - `nextCursor`: `string | null` (paginación por cursor);
  - incluye visitas anuladas con `voided: true` (`RN-25`).

Queda **fuera** de este ticket (para no chocar con otras ramas ni adelantarnos a tickets siguientes):
- Canje de recompensas y botón `"Canjear"` (`#82` — la API de canjes `#57`/`#58`/`#59` aún está abierta). Cuando una recompensa alcanza el saldo se muestra el badge `lime` `"Recompensa lista"`, sin acción muerta.
- Invitación o acceso a reseñar una visita (`#83`).
- Pantalla de Inicio con resumen de cartones (`02-home-mobile` / `/inicio`).
- Modificaciones en `/mi-qr`, `/escanear`, `apps/api/` o `packages/shared/`.

## Decisiones (para objetar al revisar)
1. **Ruta privada `/mis-sellos` y encendido en la navegación (`destinations.ts`).**
   - Se agrega `routes.stamps = '/mis-sellos'` en `apps/web/src/lib/routes.ts` (+ `routes.test.ts`).
   - En `apps/web/src/lib/navigation/destinations.ts`, el destino `stamp-cards` (`Mis sellos`, `href: routes.stamps`) pasa a `ready: true` y `audience: ['customer']` (igual que `my-qr`: pide sesión, por lo que no se muestra al visitante ni al administrador por `RN-27`, y queda visible en barra inferior y barra superior para clientes autenticados). Se actualizan `destinations.test.ts` y `app-shell.test.tsx`.
   - `apps/web/app/mis-sellos/page.tsx` declara `metadata` (`title: 'Mis sellos · Cartio'`, `robots: { index: false }`) y envuelve `<MyStampsScreen />` dentro de `<RequireSession>` en columna centrada de cliente (`max-w-120`, `docs/design.md:99`).
   - Antes de pedir cartones o historial, `MyStampsScreen` comprueba `useCurrentUser()`: si `profile.role !== 'customer'` (`RN-27`), bloquea la pantalla con `"Esta pantalla es solo para clientes."` y enlace `"Volver al inicio"` sin llamar a `/me/stamp-cards` ni `/me/visits`.
2. **Estructura en dos pestañas con `SegmentedTabs`: `"Cartones"` e `"Historial"`.**
   - `docs/screens.md:391` marca la pantalla completa de `"Mis sellos"` como sin diseño propio y `GET /me/visits` es global del cliente (no se filtra por comercio en el backend).
   - Usar `<SegmentedTabs>` (ya implementado en `#198`) con `"Cartones"` (activa por defecto) e `"Historial"` mantiene la columna de 480 px limpia, accesible por teclado y con carga/error/vacío independientes entre ambas consultas.
3. **Componente `StampCard` fiel a `docs/design.md` › Cartón de sellos y `docs/screens.md` › HU-08.**
   - Superficie `paper` con `border-3 border-ink rounded-lg shadow-lg` (`stroke-thick`, `radius-lg`, `shadow-lg`), nombre del comercio en `h2` con estilo `h3` y contador `balance/stampCost` siempre visible en `font-mono font-bold` (junto al badge `lime` `"Recompensa lista"` cuando hay recompensa alcanzable y el comercio está activo, o `"Desactivado"` por `RN-24`).
   - **Orden de cartones:** comercios activos con al menos una recompensa lista primero (`docs/screens.md:367`), luego activos con sellos en progreso, luego activos con saldo `0` y al final desactivados (`merchant.active === false`), conservando el orden alfabético de la API dentro de cada grupo.
   - **Grilla visual de sellos:** usa la recompensa objetivo del cartón (la primera pendiente o, si ya completó todas, la de menor costo alcanzable):
     - Si `stampCost <= 12`: grilla de círculos (`grid-cols-4` para 8, `grid-cols-6` para 12, `grid-cols-5` en el resto, `docs/design.md:257`): obtenidos en `lime` con tilde `ink` y `shadow-sm`; pendientes en `sunken` con borde punteado; último con ícono de regalo en `orange-soft` (o `lime` con aro `ink` al completarlo). Todos decorativos (`aria-hidden="true"`), con `aria-label` descriptivo en el contenedor (`"Cartón de sellos de <comercio>: X de Y"`).
     - Si `stampCost > 12` (hasta 50 por `RN-26`): barra de progreso accesible con contador `balance/stampCost` para no saturar pantallas de 375 px.
     - Si `rewards.length === 0`: muestra el saldo actual y el aviso `"Este comercio todavía no tiene recompensas activas."`.
   - **Saldo, vencimiento y faltante por recompensa (`RN-06`, `RN-26`, `RN-40`):**
     - Muestra el vencimiento más próximo (`nextExpirationAt`) formateado en `es-AR` con `timeZone: 'America/Argentina/Buenos_Aires'` (`"El sello más próximo vence el 2 jun 2027."`), o `"No tenés sellos vigentes en este comercio."` si `balance === 0`.
     - Lista **todas** las recompensas activas del comercio con su costo en `font-mono` y el faltante exacto (`"Te falta 1 sello"`, `"Te faltan N sellos"`, o badge `lime` `"Recompensa lista"` cuando `stampsNeeded === 0` y `merchant.active`).
   - **Comercio desactivado (`RN-24`):** se muestra el cartón con badge `"Desactivado"` y `<Banner tone="neutral" announce={false}>` explicando que conservás tu cartón pero por ahora no se pueden sumar sellos ni canjear (y sin badge `"Recompensa lista"`).
   - **Estado vacío de cartones (`02b-home-vacio-mobile`):** `<EmptyState>` con `"Tu primer sello te espera"`, texto explicativo, botón primario `"Escanear QR del comercio"` (`routes.scan`) y enlace `"Mostrar mi QR en la caja"` (`routes.myQr`, `min-h-11`).
4. **Historial de visitas (`VisitHistoryList`) con paginación por cursor y anuladas marcadas (`RN-25`, `RN-40`).**
   - Hook `useVisitHistory` con `useInfiniteQuery` contra `GET /me/visits` (`limit=20` y `cursor` con `nextCursor`), validado con `customerVisitHistoryResponseSchema`.
   - Cada fila muestra el comercio, la fecha y hora en `America/Argentina/Buenos_Aires` (`RN-40`), y a la derecha `"+1 sello"` en `font-mono`.
   - Si `visit.voided === true` (`RN-25`): nombre y fecha tachados (`line-through text-ink-muted`), `<Badge>` `"Anulada"` y aclaración `"Anulada por el comercio"` (nunca `"+1 sello"` y nunca solo color/tachado).
   - Botón `"Cargar más visitas"` (`loading={isFetchingNextPage}`) cuando `hasNextPage` es `true`, con manejo de error de página siguiente y botón `"Reintentar"`.
   - Estado vacío con `<EmptyState>` y acceso a `routes.scan` / `routes.myQr`.

## Diseño
```
apps/web/
├── app/
│   └── mis-sellos/
│       └── page.tsx                              # metadata noindex + <RequireSession><MyStampsScreen /></RequireSession>
└── src/
    ├── lib/
    │   ├── routes.ts                             # + routes.stamps = '/mis-sellos' (+ routes.test.ts)
    │   ├── navigation/
    │   │   ├── destinations.ts                   # stamp-cards: ready: true, audience: ['customer'], href: routes.stamps
    │   │   └── destinations.test.ts              # actualizado con stamp-cards activo para clientes
    │   └── stamps/
    │       ├── format-stamp-dates.ts             # formateo RN-40 (America/Argentina/Buenos_Aires) y orden de cartones
    │       ├── format-stamp-dates.test.ts        # bordes de medianoche UTC/ART y ordenamiento
    │       ├── use-stamp-cards.ts                # useQuery GET /me/stamp-cards validado con stampCardsResponseSchema
    │       ├── use-stamp-cards.test.tsx
    │       ├── use-visit-history.ts              # useInfiniteQuery GET /me/visits con cursor y customerVisitHistoryResponseSchema
    │       └── use-visit-history.test.tsx
    └── components/
        ├── navigation/
        │   └── app-shell.test.tsx                # actualizado con Mis sellos visible para clientes
        └── stamps/
            ├── stamp-card.tsx                    # cartón neobrutalista (saldo, grilla, vencimiento, recompensas, RN-24)
            ├── stamp-card.test.tsx               # unitarios de estados (en progreso, completo, saldo 0, >12, sin recompensas, RN-24) + axe
            ├── visit-history-list.tsx            # lista paginada de visitas con anuladas marcadas (RN-25)
            └── my-stamps-screen.tsx              # pantalla /mis-sellos con SegmentedTabs (Cartones / Historial), RN-27, carga/error/vacío
            └── my-stamps-screen.test.tsx         # integración con MSW, paginación, anuladas, RN-06/24/25/26/27/40 y axe
```

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde)

### Fase 1 — Ruta, navegación, utilidades de formato y hooks de datos
- Sumar `routes.stamps = '/mis-sellos'` (+ `routes.test.ts`).
- Activar `stamp-cards` en `destinations.ts` (`ready: true`, `audience: ['customer']`) y actualizar `destinations.test.ts` y `app-shell.test.tsx`.
- Implementar `format-stamp-dates.ts` (fechas en `America/Argentina/Buenos_Aires` para vencimientos y visitas + ordenamiento de cartones) y `format-stamp-dates.test.ts`.
- Implementar `use-stamp-cards.ts` + `use-stamp-cards.test.tsx` y `use-visit-history.ts` + `use-visit-history.test.tsx` (MSW, `Authorization`, paginación por cursor, errores y `invalid_response`).

### Fase 2 — Componentes `StampCard`, `VisitHistoryList` y pantalla `/mis-sellos`
- Implementar `stamp-card.tsx` + `stamp-card.test.tsx` (grilla neobrutalista 4/5/6 columnas, barra para > 12, vencimiento `RN-06`/`RN-40`, faltante de cada recompensa `RN-26`, badge `lime` `"Recompensa lista"`, saldo 0, sin recompensas y comercio desactivado `RN-24` + `axe`).
- Implementar `visit-history-list.tsx` (filas con fecha/hora ART, `"+1 sello"`, anuladas tachadas con badge `"Anulada"` y `"Anulada por el comercio"` por `RN-25`, botón `"Cargar más visitas"`, error de paginación y estado vacío).
- Implementar `my-stamps-screen.tsx` y `apps/web/app/mis-sellos/page.tsx` (`SegmentedTabs` `"Cartones"` / `"Historial"`, control de `RN-27`, esqueletos accesibles, manejo de errores con `"Reintentar"` y estados vacíos con accesos a `/escanear` y `/mi-qr`).

### Fase 3 — Tests de integración, accesibilidad y cierre documental
- Implementar `my-stamps-screen.test.tsx`:
  - metadata `noindex` y redirección de visitante a `/ingresar?next=%2Fmis-sellos`;
  - `rn27` administrador bloqueado sin llamar a `/me/stamp-cards` ni `/me/visits`;
  - carga (`aria-busy`), error con `"Reintentar"` y estado vacío de cartones e historial;
  - `rn06` `rn24` `rn26` `rn40`: orden de cartones (recompensa lista primero), saldo, vencimiento más próximo en borde de medianoche UTC/ART, faltante de múltiples recompensas, saldo 0 y comercio desactivado;
  - `rn25` `rn40`: historial con visitas normales (`+1 sello`) y anuladas marcadas (`Anulada` + tachado), y paginación con `"Cargar más visitas"`;
  - `expectNoAxeViolations` en cartones, vacío, error e historial.
- Actualizar `apps/web/README.md`, `docs/design.md` (estado de destino `Mis sellos` y componente Cartón de sellos) y `CHANGELOG.md`.
- Correr `npm test -w apps/web`, `npm run typecheck`, `npm run lint` y `npm run build -w apps/web`.

## Verificación
- `npm test -w apps/web`, `npm run typecheck`, `npm run lint` y `npm run build -w apps/web` en verde.
- Revisión manual opcional en `npm run dev`: entrar como cliente a `/mis-sellos` desde la barra de navegación, recorrer pestañas `"Cartones"` e `"Historial"`, verificar en 375 px y escritorio (columna centrada de 480 px).
