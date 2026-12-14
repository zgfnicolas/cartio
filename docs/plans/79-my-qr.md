# Plan: Mi QR del cliente

Fecha: 2026-12-11 · Issue: #79 (spec #23, ticket 10.1) · Rama: `feat/79-mi-qr` · Estado: Implementado; pendiente de revisión y commit

## Contexto
Los bloqueos ya están resueltos: #70 dejó los componentes base (`Card`, `Button`, `Skeleton`), #71 dejó el cliente HTTP tipado (`apiClient`, `ApiError`, `errorMessage`), #72 dejó `EmailVerificationNotice` (`POST /auth/resend-verification` con 60 s de enfriamiento) y #73 dejó `SessionProvider`, `RequireSession` y `useCurrentUser` (`GET /api/v1/me`).

Lo que ya existe en la API y en `@cartio/shared`:
- **Emisión del QR del cliente (`POST /api/v1/me/qr`):** requiere sesión (`authenticate`), rol `customer` (`requireRole('customer')`, `RN-27`) y email verificado (`requireVerified()`, `RN-22`). Devuelve `200` con `customerQrResponseSchema` (`{ token: string, expiresAt: string }`, válido por 60 s y de un solo uso; `RN-03`, ADR 0007).
- **Librería de QR definida en `docs/stack.md` y spec #23:** `qrcode.react` `4.2.0` (SVG, sin dependencias transitivas, peer `react ^19`). Todavía no está instalada en `apps/web/package.json` → requiere confirmación del usuario antes de correr `npm install --save-exact qrcode.react@4.2.0 -w apps/web`.

Queda **fuera** de este ticket:
- Lector del QR del comercio y geolocalización (#80).
- Cartones de sellos e historial de visitas (#81) y canjes (#82).
- Barra de navegación definitiva del cliente (se expone `routes.myQr = '/mi-qr'` sin modificar `UserNav` para no ampliar el alcance).

## Decisiones (para objetar al revisar)
1. **Dependencia exacta `qrcode.react@4.2.0` en `apps/web`.** Sigue `docs/stack.md` › Web y el spec #23. Se instala con `npm install --save-exact qrcode.react@4.2.0 -w apps/web` una vez aprobado este plan.
2. **Ruta privada `/mi-qr` (`apps/web/app/mi-qr/page.tsx`).**
   - Metadata con `title: 'Mi QR · Cartio'` y `robots: { index: false }`.
   - `routes.myQr = '/mi-qr'` agregado en `apps/web/src/lib/routes.ts` (con test en `routes.test.ts`).
   - Envuelta en `<RequireSession>` para que un visitante sea redirigido a `/ingresar?next=%2Fmi-qr`.
3. **Control por estado de perfil antes de emitir el token (`RN-22`, `RN-27`).**
   - Consulta `useCurrentUser()` (`GET /api/v1/me`).
   - Mientras carga el perfil: esqueleto con `role="status" aria-busy="true"` y `<span className="sr-only">Cargando tu QR…</span>`.
   - Si `profile.role !== 'customer'` (ej. `admin`, `RN-27`): aviso claro `"Esta pantalla es solo para clientes"` con enlace `"Volver al inicio"`, sin llamar a `POST /api/v1/me/qr`.
   - Si `profile.emailVerified === false` (`RN-22`, US 20): muestra el título `"Mi QR"`, una explicación breve y reutiliza `<EmailVerificationNotice />` (con `"Reenviar el enlace"` y enfriamiento de 60 s), sin llamar a `POST /api/v1/me/qr`.
   - Si el perfil falla al cargar: `Card` en `role="alert"` con mensaje traducido y `"Reintentar"`.
4. **Renovación automática cada 30 s y sin caché entre visitas (`RN-03`, ADR 0007).**
   - `useCustomerQr(enabled)` (`src/lib/stamps/use-customer-qr.ts`): usa `useQuery` con `useSessionApiClient()` llamando a `POST /me/qr` (`auth: true`, `response: customerQrResponseSchema`, `signal`), `staleTime: 0`, `gcTime: 0` (nunca reutiliza un token viejo de un solo uso al volver a entrar), `refetchInterval: 30_000`, `refetchIntervalInBackground: false` y `refetchOnWindowFocus: true`.
   - Exporta la constante `CUSTOMER_QR_REFRESH_MS = 30_000`.
   - El token crudo nunca se imprime en pantalla ni en consola.
5. **Cuenta regresiva y accesibilidad (`RNF-05`).**
   - Al llegar cada token nuevo se reinicia una cuenta regresiva de 30 s (acotada también a `expiresAt - now` por si hubo demora de red), actualizada cada 1 s con `setInterval` y limpiada en el cleanup del efecto.
   - Muestra `"Se renueva en XX s"` (`font-mono tabular-nums`), una barra de progreso sólida (`role="progressbar"`, sin transparencias) y un botón secundario `"Renovar ahora"` (`loading={isFetching}`) para generar otro QR manualmente después de un escaneo.
   - Región `role="status"` montada desde el inicio que anuncia únicamente cuando el QR se renovó (`"QR renovado"`), evitando saturar lectores de pantalla cada segundo.
6. **QR de pantalla completa y alto contraste (`05b-mi-qr-mobile` en `docs/screens.md`, `docs/design.md`).**
   - Contenedor `min-h-dvh` centrado (`max-w-120`), encabezado con botón `"✕"` + `"Mi QR"`, `h1` `"Mostrale este QR a la caja"`, tarjeta con `border-3` (`stroke-thick`), sombra `shadow-lg` y margen blanco generoso (`p-6`, *quiet zone*) alrededor de `<QRCodeSVG value={token} bgColor="var(--color-paper)" fgColor="var(--color-ink)" level="M" aria-label="Tu QR para sumar un sello" />`.
   - Banner `orange-soft` explicando el uso único cada 30 s y pie `"<Nombre> · subí el brillo si la caja no lo lee"` como referencia visual para la persona de la caja.
   - Si el QR vence (60 s sin renovación exitosa), se oculta el SVG y se ofrece generar uno nuevo (`RN-03`).
7. **Sin cambios en `apps/api` ni en `packages/shared`.**

## Diseño
```
apps/web/
├── package.json                                # + qrcode.react@4.2.0 (con permiso)
├── app/
│   └── mi-qr/
│       └── page.tsx                            # metadata noindex + <RequireSession><MyQrScreen /></RequireSession>
└── src/
    ├── lib/
    │   ├── routes.ts                           # + routes.myQr = '/mi-qr'
    │   ├── routes.test.ts                      # + verificación de routes.myQr
    │   └── stamps/
    │       ├── use-customer-qr.ts              # CUSTOMER_QR_REFRESH_MS + useCustomerQr(enabled) contra POST /me/qr
    │       └── use-customer-qr.test.tsx
    └── components/
        └── stamps/
            ├── my-qr-screen.tsx                # pantalla completa: QR SVG, cuenta regresiva 30 s, renovar, aviso RN-22, rol RN-27 y errores
            └── my-qr-screen.test.tsx           # integración con MSW, fake timers (renovación 30 s), RN-22 y axe
```

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde)

### Fase 1 — Dependencia, ruta y hook `useCustomerQr`
- Instalar `qrcode.react@4.2.0` en `apps/web` (previa confirmación del usuario).
- Agregar `myQr: '/mi-qr'` en `apps/web/src/lib/routes.ts` y cubrirlo en `routes.test.ts`.
- Implementar `src/lib/stamps/use-customer-qr.ts` y `use-customer-qr.test.tsx`:
  - emite token con `POST /api/v1/me/qr` llevando `Authorization: Bearer …` y validando `customerQrResponseSchema`;
  - cuando `enabled: false` no hace pedidos;
  - propaga `ApiError` (ej. `403`, `500`) e `invalid_response` ante payload malformado.

### Fase 2 — Pantalla `MyQrScreen` y ruta `/mi-qr`
- Implementar `src/components/stamps/my-qr-screen.tsx` y `apps/web/app/mi-qr/page.tsx`:
  - esqueleto accesible durante la carga inicial;
  - aviso `<EmailVerificationNotice />` si `emailVerified === false` (`RN-22`) sin llamar a `POST /me/qr`;
  - aviso de solo clientes si `role !== 'customer'` (`RN-27`) sin llamar a `POST /me/qr`;
  - QR SVG de alto contraste a pantalla completa, cuenta regresiva de 30 s con `progressbar`, botón `"Renovar ahora"`, anuncio `role="status"` al renovarse y manejo de error en `role="alert"` con `"Reintentar"`.

### Fase 3 — Tests de integración con MSW, timers y `axe-core`
- `my-qr-screen.test.tsx`:
  - cliente verificado ve el QR SVG, la cuenta regresiva y el QR se renueva automáticamente al pasar 30 s (`rn03`), cambiando el SVG y anunciando `"QR renovado"`;
  - botón `"Renovar ahora"` pide un token nuevo;
  - cliente sin verificar ve el aviso de verificación con `"Reenviar el enlace"` y no llama a `POST /me/qr` (`rn22`) + `axe`;
  - administrador ve el aviso de acceso solo para clientes y no llama a `POST /me/qr` (`rn27`);
  - visitante (vía `RequireSession`) redirige a `/ingresar?next=%2Fmi-qr`;
  - error 500 en `role="alert"` con mensaje traducido y `"Reintentar"`;
  - `axe-core` sin violaciones en pantalla con QR activo y con aviso de verificación.

### Fase 4 — Documentación, `/evaluate` y cierre
- Actualizar `apps/web/README.md` (ruta `mi-qr/`, `components/stamps/`, `lib/stamps/`), `CHANGELOG.md` (`[Sin publicar]`) y anotar la fecha de instalación en `docs/stack.md` si corresponde.
- Correr `npm test -w apps/web`, `npm run typecheck -w apps/web`, `npm run lint` y `npm run build -w apps/web`.
- Correr `/evaluate`, resolver hallazgos dentro del alcance de #79, commitear, pushear y abrir PR hacia `develop` (con permiso) con `Closes #79` y `Refs: RN-03, RN-22, RN-27`.

## Verificación
- `npm test -w apps/web`, `npm run lint`, `npm run typecheck` y `npm run build -w apps/web` en verde.
- Revisión manual con `npm run dev` y API levantada:
  - entrar a `/mi-qr` sin sesión → redirige a `/ingresar?next=%2Fmi-qr`;
  - ingresar como cliente sin verificar → muestra el aviso de verificar email con `"Reenviar el enlace"`;
  - ingresar como cliente verificado → muestra el QR de alto contraste a pantalla completa, la cuenta regresiva descuenta segundo a segundo y a los 30 s se renueva automáticamente.
