# Plan: escanear el QR del comercio

Fecha: 2026-12-11 · Issue: #80 (spec #23, ticket 10.2) · Rama: `feat/80-escanear-qr-del-comercio` · Estado: Implementado y evaluado; listo para PR

## Contexto
Los bloqueos ya están resueltos: #70 dejó los componentes base (`Card`, `Button`, `Skeleton`), #71 dejó `apiClient`, #72 dejó `EmailVerificationNotice`, #73 dejó `RequireSession` y `useCurrentUser`, y #79 dejó `/mi-qr` (`routes.myQr`) como alternativa cuando no se puede escanear.

Lo que ya existe en la API y en `@cartio/shared`:
- **Escaneo del QR del comercio (`POST /api/v1/merchants/:merchantId/visits/scan`):**
  - requiere sesión (`authenticate`), rol `customer` (`RN-27`) y email verificado (`RN-22`);
  - header opcional `Idempotency-Key` (`visitIdempotencyKeySchema`, 8–100 chars) para reintentos seguros;
  - cuerpo (`merchantQrScanRequestSchema`): `{ token, location: { lat, lng, accuracy } }`;
  - respuesta `201` (`checkoutVisitResponseSchema`): `{ visitId, stampId, businessDate, stampExpiresAt }`;
  - errores de negocio (`stamps-checkout.controller.ts`): `400 invalid_qr` (`RN-03`), `409 qr_used` (`RN-03`), `400 inaccurate_location` (`RN-04`, precisión > 100 m), `403 outside_geofence` (`RN-04`, > 150 m), `409 already_visited_today` (`RN-02`), `403 member_cannot_earn` (`RN-08`), `404 not_found` (`RN-24`), `422 idempotency_conflict`, `503 checkout_unavailable`.
- **Formato del QR del comercio (`stamps-qr-token.ts`):** JWT firmado (`kind: 'merchant'`, `sub: merchantId` UUID). La web solo decodifica el payload sin verificar la firma para extraer `merchantId` y validar `kind === 'merchant'` antes de llamar a `POST /merchants/:merchantId/visits/scan`; la firma, vencimiento, un solo uso y geocerca los valida siempre el servidor (`RN-01`, `RN-03`, `RN-04`).
- **Librería del lector (`docs/stack.md:99`, spec #23):** `barcode-detector` `3.2.3` (polyfill sobre `zxing-wasm`), instalada en `apps/web/package.json` con confirmación del usuario (`--save-exact`).

Queda **fuera** de este ticket:
- Cartón completo del comercio tras sumar el sello (#81 — en el éxito mostramos `"Sello sumado"` con fecha de vencimiento del sello y enlace al inicio; cuando exista #81 se puede enlazar al cartón).
- Barra de navegación definitiva del cliente y Modo caja del comercio (specs siguientes).

## Decisiones (para objetar al revisar)
1. **Dependencia `barcode-detector@3.2.3` y copia del `.wasm` en el build.**
   - Se instala con `npm install --save-exact barcode-detector@3.2.3 -w apps/web` (previa confirmación).
   - Un script `apps/web/scripts/copy-qr-wasm.mjs` copia `zxing_reader.wasm` desde `node_modules` hacia `apps/web/public/zxing_reader.wasm` (ignorado en `.gitignore`), ejecutado automáticamente en `dev`, `dev:https` y `build` de `apps/web/package.json`.
   - En runtime, `prepareZXingModule({ overrides: { locateFile: (path) => '/' + path } })` carga el `.wasm` desde el propio sitio (`'self'`, nunca desde CDN; ADR 0013).
   - En `apps/web/src/lib/security-headers.ts` se suma `'wasm-unsafe-eval'` a `script-src` (permite instanciar WebAssembly sin habilitar `unsafe-eval` de JS), cubierto en `proxy.test.ts`.
2. **Ruta privada `/escanear` (`apps/web/app/escanear/page.tsx`).**
   - Metadata `title: 'Sumar sello · Cartio'` y `robots: { index: false }`.
   - `routes.scan = '/escanear'` agregado en `apps/web/src/lib/routes.ts` (+ `routes.test.ts`).
   - Envuelta en `<RequireSession>`. Controla perfil antes de pedir permisos:
     - `profile.role !== 'customer'` (`RN-27`) → aviso `"Esta pantalla es solo para clientes."` + enlace a `/`.
     - `!profile.emailVerified` (`RN-22`) → reutiliza `<EmailVerificationNotice />` (sin pedir cámara ni ubicación).
3. **Flujo con explicación previa antes de pedir cámara y ubicación (AC #1, `docs/screens.md` › HU-07).**
   - **Paso `intro` (explicación previa):** explica en lenguaje claro para qué se piden la cámara (leer el QR de la caja) y la ubicación precisa (confirmar que estás a 150 m o menos del comercio; no se guarda, `RNF-09`). Botón primario `"Activar cámara y escanear"` y enlace alternativo `"No puedo escanear: mostrar mi QR"` (`/mi-qr`).
   - **Paso `scanning` (`05-sello-mobile`):** monta el componente del lector cargado dinámicamente con `next/dynamic(..., { ssr: false })` (`QrCameraScanner`).
     - Solicita la cámara trasera (`facingMode: { ideal: 'environment' }`) y **libera siempre todos los tracks (`track.stop()`) en el cleanup del Effect**, al detectar un QR, al cambiar de paso o al desmontar.
     - Si la cámara falla o el usuario niega el permiso → estado de error claro con botón primario `"Mostrar mi QR a la caja"` (`/mi-qr`, US 7) y `"Probar de nuevo"`.
   - **Al leer un QR (`submitting`):**
     - Detiene la cámara de inmediato y decodifica el payload con `parseMerchantQrToken(raw)` (`src/lib/stamps/parse-merchant-qr.ts`). Si no es un QR de comercio válido (`kind !== 'merchant'` o `sub` no es UUID), pasa a error `"Ese QR no es de un comercio de Cartio"` sin pedir ubicación ni ir a la API.
     - Recién ahí solicita la ubicación precisa (`navigator.geolocation.getCurrentPosition` con `enableHighAccuracy: true`, `maximumAge: 0`, `timeout: 10_000`) tal como pide US 4 ("me pida la ubicación precisa recién al escanear"). Si el permiso se niega o falla → estado `05-error-ubicacion-mobile` con `"Mostrar mi QR a la caja"` (`/mi-qr`).
     - Envía `POST /merchants/${merchantId}/visits/scan` con `auth: true`, `idempotencyKey` (`crypto.randomUUID()`), `request: merchantQrScanRequestSchema`, `response: checkoutVisitResponseSchema`. Nunca guarda coordenadas en URL, storage ni logs (`RNF-09`).
4. **Soporte opcional de `Idempotency-Key` en `apiClient` (`apps/web/src/lib/api/client.ts`).**
   - Se agrega `idempotencyKey?: string` a `WriteOptions` para enviar el header `Idempotency-Key`, con test unitario en `client.test.ts`.
5. **Pantallas de éxito y de cada rechazo (`docs/screens.md:347-354`, `RNF-05`).**
   - **Éxito:** región `role="status"` anunciando `"Sello sumado"`, tarjeta de confirmación con fecha de vencimiento del sello (`stampExpiresAt` en hora de Argentina, `RN-40`) y botón `"Seguir"`.
   - **Rechazos con textos y acciones alineados a `docs/screens.md`:**
     - `outside_geofence` (`RN-04`, `05-error-fuera-mobile`): `"Parece que no estás en el comercio"` · primario `"Mostrar mi QR a la caja"` (`/mi-qr`) · `"Probar de nuevo"`.
     - `inaccurate_location` / error de GPS (`RN-04`, `05-error-ubicacion-mobile`): `"Activá la ubicación precisa"` · primario `"Mostrar mi QR a la caja"` (`/mi-qr`) · `"Probar de nuevo"`.
     - `already_visited_today` (`RN-02`, `05-error-ya-sumaste-mobile`): `"Ya sumaste el sello de hoy"` · `"Volver al inicio"`.
     - `invalid_qr` / `qr_used` (`RN-03`, `05-sello-errores-mobile`): `"Ese QR ya no sirve"` · primario `"Escanear otra vez"` · enlace `"Mostrar mi QR"` (`/mi-qr`).
     - `member_cannot_earn` (`RN-08`): `"No podés sumar sellos en tu comercio"` · `"Volver al inicio"`.
     - `not_found` (`RN-24`) y otros errores: mensaje traducido en `role="alert"` + `"Probar de nuevo"` y `"Mostrar mi QR"`.
   - Se suman los códigos nuevos de escaneo en `apps/web/src/lib/api/error-messages.ts`.
6. **Sin cambios en `apps/api` ni en `packages/shared`.**

## Diseño
```
apps/web/
├── package.json                                  # + barcode-detector@3.2.3 (con permiso); scripts dev/dev:https/build copian el .wasm
├── scripts/
│   └── copy-qr-wasm.mjs                          # copia zxing_reader.wasm a public/zxing_reader.wasm
├── app/
│   └── escanear/
│       └── page.tsx                              # metadata noindex + <RequireSession><ScanMerchantQrScreen /></RequireSession>
└── src/
    ├── lib/
    │   ├── routes.ts                             # + routes.scan = '/escanear'
    │   ├── security-headers.ts                   # + 'wasm-unsafe-eval' en script-src (con test en proxy.test.ts)
    │   ├── api/
    │   │   ├── client.ts                         # + idempotencyKey opcional en WriteOptions (+ client.test.ts)
    │   │   └── error-messages.ts                 # + invalid_qr, qr_used, inaccurate_location, outside_geofence, already_visited_today, member_cannot_earn, idempotency_conflict
    │   └── stamps/
    │       ├── parse-merchant-qr.ts              # extrae { token, merchantId } de un JWT de comercio sin verificar firma
    │       ├── parse-merchant-qr.test.ts
    │       ├── request-precise-location.ts       # wrapper tipado sobre navigator.geolocation con enableHighAccuracy: true
    │       ├── request-precise-location.test.ts
    │       ├── use-scan-merchant-qr.ts           # useMutation contra POST /merchants/:merchantId/visits/scan con Idempotency-Key
    │       └── use-scan-merchant-qr.test.tsx
    └── components/
        └── stamps/
            ├── qr-camera-scanner.tsx             # lector con barcode-detector (wasm local) y cleanup garantizado de MediaStream
            ├── qr-camera-scanner.test.tsx        # cámara simulada: detección de QR, error de permiso y track.stop() al salir
            ├── scan-result-view.tsx              # vistas de resultado (éxito + cada rechazo de docs/screens.md)
            ├── scan-merchant-qr-screen.tsx       # coordina intro, lector dinámico (next/dynamic ssr:false), GPS, mutación y resultados
            └── scan-merchant-qr-screen.test.tsx  # integración con MSW, cámara y GPS simulados, todos los rechazos y axe
```

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde)

### Fase 1 — Dependencia, copia de `.wasm`, CSP y utilidades de escaneo
- Instalar `barcode-detector@3.2.3` en `apps/web` (con confirmación del usuario).
- Crear `apps/web/scripts/copy-qr-wasm.mjs`, cablearlo en `apps/web/package.json` (`dev`, `dev:https`, `build`) e ignorar `apps/web/public/zxing_reader.wasm` en `.gitignore`.
- Sumar `'wasm-unsafe-eval'` a `script-src` en `security-headers.ts` (+ `proxy.test.ts`).
- Sumar `routes.scan = '/escanear'` (+ `routes.test.ts`), `idempotencyKey` en `client.ts` (+ `client.test.ts`) y los códigos de escaneo en `error-messages.ts`.
- Implementar `parse-merchant-qr.ts`, `request-precise-location.ts`, `use-scan-merchant-qr.ts` y sus tests.

### Fase 2 — Lector de cámara y pantalla de escaneo
- `qr-camera-scanner.tsx` + `qr-camera-scanner.test.tsx`: usa `barcode-detector/ponyfill` con `locateFile` apuntando a `/zxing_reader.wasm`, `getUserMedia({ video: { facingMode: { ideal: 'environment' } } })` y `track.stop()` garantizado en cleanup y al detectar un código.
- `scan-result-view.tsx`: vistas de éxito (`"Sello sumado"`) y de cada rechazo (`RN-02`, `RN-03`, `RN-04`, `RN-08`, `RN-24`, permisos de cámara y ubicación) con la alternativa `"Mostrar mi QR a la caja"` (`/mi-qr`).
- `scan-merchant-qr-screen.tsx` + `app/escanear/page.tsx`: carga `QrCameraScanner` con `next/dynamic(..., { ssr: false })`, controla `RN-22` (`EmailVerificationNotice`) y `RN-27` (solo clientes), muestra explicación previa antes de pedir cámara y ubicación, y anuncia el cambio de estado con `role="status"`.

### Fase 3 — Tests de integración con cámara y GPS simulados + `axe-core`
- `scan-merchant-qr-screen.test.tsx`:
  - explicación previa visible antes de pedir cámara o GPS (`getUserMedia` y `getCurrentPosition` no llamados al abrir) + `axe`;
  - flujo feliz: activa cámara → detecta QR de comercio → detiene cámara → pide ubicación precisa (`enableHighAccuracy: true`) → `POST /merchants/:merchantId/visits/scan` con `Idempotency-Key` → muestra `"Sello sumado"` en `role="status"` + `axe`;
  - rechazos de negocio: `outside_geofence` (`rn04`), `inaccurate_location` (`rn04`), `already_visited_today` (`rn02`), `invalid_qr` / `qr_used` (`rn03`), `member_cannot_earn` (`rn08`), con enlace a `/mi-qr` cuando corresponde;
  - errores de navegador: cámara denegada y ubicación denegada ofrecen `"Mostrar mi QR a la caja"` (`/mi-qr`);
  - `rn22` sin verificar (aviso sin pedir cámara/GPS) y `rn27` admin bloqueado;
  - `metadata` noindex y redirección de visitante a `/ingresar?next=%2Fescanear`.

### Fase 4 — Documentación, `/evaluate` y cierre
- Actualizar `docs/stack.md` (fecha de instalación de `barcode-detector@3.2.3`), `apps/web/README.md` y `CHANGELOG.md`.
- Correr `npm test -w apps/web`, `npm run typecheck -w apps/web`, `npm run lint` y `npm run build -w apps/web` (verificando que `public/zxing_reader.wasm` se copia en el build).
- Correr `/evaluate`, resolver hallazgos dentro del alcance de #80, commitear, pushear y abrir PR hacia `develop` (con permiso) con `Closes #80` y `Refs: HU-07, RN-01, RN-02, RN-03, RN-04, RN-08, RN-22, RN-27`.

## Verificación
- `npm test -w apps/web`, `npm run lint`, `npm run typecheck` y `npm run build -w apps/web` (con `public/zxing_reader.wasm` generado) en verde.
- Prueba manual en celular real con `npm run dev:https` (anotada en "Cómo probarlo" del PR):
  - abrir `/escanear`, revisar explicación previa, aceptar cámara y ubicación precisa, escanear un QR de comercio y verificar `"Sello sumado"`, y confirmar que la luz de cámara se apaga al salir.
