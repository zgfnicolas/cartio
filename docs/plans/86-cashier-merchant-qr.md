# Plan del #86 · Modo caja con el QR del comercio

Rama: `feat/86-modo-caja-qr-comercio`. Base: `develop` (`4542997`).
Issue: #86 · Spec: #24 (Spec 11) · HU-13 · Tableros: `06-caja-mobile`, `06b-cobrar-mobile`, `06c-sello-sumado-mobile`.
Reglas: RN-01, RN-03, RN-04, RN-21, RN-22, RN-24.

## Contexto y piezas que se reutilizan

- **API ya implementada (#52):**
  - `POST /api/v1/merchants/:merchantId/qr` → `201` con `merchantQrResponseSchema` (`{ token, jti, expiresAt }`).
  - `GET /api/v1/merchants/:merchantId/qr/:jti` → `200` con `merchantQrStatusSchema` (`{ status: 'pending' }` | `{ status: 'expired' }` | `{ status: 'used', firstName }`).
  - Errores mapeados en `apps/web/src/lib/api/error-messages.ts` (`checkout_unavailable`, `not_found`, `forbidden`).
- **Modo caja ya implementado (#85):**
  - `apps/web/src/components/cashier/cashier-screen.tsx` resuelve sesión, verificación de email, membresía activa y encabezado `ink` del Modo caja en `/caja/[merchantId]`.
  - `apps/web/src/components/cashier/cashier-checkout.tsx` maneja los estados del Modo caja, el botón `size="cashier"` (≥ 48 px) y la pantalla `06c-sello-sumado-mobile`.
- **QR del cliente ya implementado (#79 / #207):**
  - `qrcode.react` (`QRCodeSVG`) ya está instalado en `apps/web`.
  - `apps/web/src/lib/stamps/parse-merchant-qr.ts` lee el JWT `token` crudo como payload del QR del comercio.
  - Patrón de reloj local (`updatedAt` vs `now`) para la cuenta regresiva sin depender de desfases de reloj entre la tablet y el servidor.

## Decisiones a confirmar

1. **Jerarquía en el inicio del Modo caja (`06-caja-mobile`):** agregar `"Cobrar con sello"` (ícono `QrCode`) como botón **Primario** (`size="cashier"`) arriba de `"Escanear QR del cliente"`, que pasa a **Secundario** (`size="cashier"`), tal como define `docs/screens.md`.
2. **Emisión solo bajo demanda (anti-abuso, `docs/sad.md`):** el QR del comercio **nunca** se emite al entrar a `/caja/[merchantId]`; recién se pide al tocar `"Cobrar con sello"`, se renueva cada 30 s y se detiene al escanearse o al tocar `"Cancelar"`.
3. **Solapamiento al rotar a los 30 s (TTL 60 s, RN-03):** al renovarse el QR a los 30 s, el `jti` anterior todavía vive 30 s en la API. Si un cliente escanea justo en el borde de la rotación, el polling cada 2 s consulta el `jti` actual y, mientras no venza, también el `jti` anterior (como máximo 2 consultas por ciclo) para que la caja muestre `"Sello sumado"` sin perder el evento.
4. **Resiliencia ante cortes y vencimiento:** si falla una renovación puntual pero el QR actual todavía no venció (< 60 s), se mantiene el QR visible con un aviso; al cumplirse los 60 s sin poder renovar (o si la API responde `expired`), se oculta el QR vencido (RN-03) y se ofrece `"Generar QR nuevo"` y `"Cancelar"`.
5. **Pérdida de acceso en curso (RN-21 / RN-24):** si `POST /qr` o `GET /qr/:jti` devuelven `403`/`404`, se detienen renovación y polling y se dispara `onAccessLost()` para refrescar membresías y bloquear la caja, igual que en `#85`.
6. **Datos en `06c-sello-sumado-mobile`:** `GET /merchants/:merchantId/qr/:jti` devuelve `{ status: 'used', firstName }` (sin `businessDate`, hora ni progreso del cartón). Se muestra `"Sello sumado a {firstName}"`, `"Registrado por {operatorName}"` y el Primario `"Listo, siguiente cliente"`, reutilizando la vista de éxito de `#85`.

## Diseño y archivos

- `apps/web/src/lib/cashier/use-merchant-qr.ts` (nuevo):
  - `MERCHANT_QR_REFRESH_MS = 30_000`, `MERCHANT_QR_TTL_MS = 60_000`, `MERCHANT_QR_POLL_MS = 2_000`.
  - Hook `useMerchantQr(merchantId, enabled)`: emite y renueva `POST /merchants/:merchantId/qr` cada 30 s (`gcTime: 0`, `staleTime: 0`, `refetchIntervalInBackground: false`, `refetchOnWindowFocus: true`), rastrea el `jti` actual y el anterior mientras siga vigente, y hace polling cada 2 s a `GET /merchants/:merchantId/qr/:jti` hasta recibir `used` (o `expired` / pérdida de acceso / cancelación).
- `apps/web/src/components/cashier/merchant-qr-charge.tsx` (nuevo):
  - Implementa `06b-cobrar-mobile`: `h1` `"Que el cliente escanee este QR"`, bajada `"Desde su app Cartio, estando en el comercio."`, `QRCodeSVG` en caja `paper` con `border-3 border-ink rounded-md shadow-lg` y `aria-label="QR del comercio, de un solo uso"`, cuenta regresiva `"Se renueva en 0:XX · sirve para un solo sello"` (`role="timer"`, `font-mono tabular-nums`), estado `"Esperando el escaneo…"` con ícono giratorio `motion-safe:animate-spin`, región `role="status"` montada desde el inicio para anunciar renovaciones (`"QR renovado"`), estados de carga/sin conexión/error/vencido y botón Secundario `"Cancelar"` (`size="cashier"`).
- `apps/web/src/components/cashier/cashier-checkout.tsx` (modificar):
  - Agrega el estado `{ kind: 'charge' }` en `Step` y el botón Primario `"Cobrar con sello"` en `start` (pasando `"Escanear QR del cliente"` a `variant="secondary"`).
  - Monta `MerchantQrCharge` en `charge`; al confirmar uso (`onUsed(firstName)`), pasa a `{ kind: 'registered', firstName }` (haciendo `businessDate` opcional en `registered` para reutilizar `06c-sello-sumado-mobile`).
- `apps/web/src/components/cashier/cashier-screen.test.tsx` (ampliar) y `apps/web/src/lib/cashier/use-merchant-qr.test.tsx` (nuevo):
  - Tests con Vitest, Testing Library, MSW y `expectNoAxeViolations`.

## Fases

### Fase 1 — Hook de QR del comercio y polling cada 2 s
- Crear `apps/web/src/lib/cashier/use-merchant-qr.ts` con emisión bajo demanda, renovación cada 30 s, polling cada 2 s (con ventana de solapamiento para el `jti` anterior vigente), limpieza al desactivar/desmontar y detección de `used`, `expired`, offline y `403`/`404`.
- Crear `apps/web/src/lib/cashier/use-merchant-qr.test.tsx` cubriendo emisión, renovación a los 30 s, polling cada 2 s, transición a `used` (deteniendo renovación y polling), escaneo del `jti` anterior en ventana de solapamiento, `expired`, offline y revocación (`403`/`404`).
- Verificación: `npm test`, `npm run lint`, `npm run typecheck`.

### Fase 2 — Pantalla `06b-cobrar-mobile` e integración en Modo caja
- Crear `apps/web/src/components/cashier/merchant-qr-charge.tsx` respetando `docs/screens.md`, `docs/design.md` y WCAG 2.2 AA (foco en `h1`, `role="status"` para renovaciones, `role="timer"`, `motion-safe:animate-spin`, botones ≥ 48 px).
- Integrar `"Cobrar con sello"` y el estado `charge` en `apps/web/src/components/cashier/cashier-checkout.tsx`, reutilizando `06c-sello-sumado-mobile` (`registered`) y `onAccessLost`.
- Ampliar `apps/web/src/components/cashier/cashier-screen.test.tsx` cubriendo:
  - el QR no se emite hasta tocar `"Cobrar con sello"`;
  - muestra el QR, la cuenta regresiva y se renueva a los 30 s;
  - al devolver `used` en el polling pasa a `"Sello sumado a <nombre>"` y permite `"Listo, siguiente cliente"`;
  - `"Cancelar"` vuelve al inicio y detiene el polling;
  - error de emisión / `503` / vencimiento a los 60 s / pérdida de acceso (`404`/`403`);
  - `expectNoAxeViolations` en `06b-cobrar-mobile` y `06c-sello-sumado-mobile`.
- Verificación: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

### Fase 3 — Evaluación y cierre
- Correr `/evaluate` (los 6 agentes de revisión) sobre el diff completo y resolver o justificar hallazgos.
- Actualizar `CHANGELOG.md` (y `docs/screens.md` si hubiera alguna aclaración necesaria).
- Verificación final: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

## Fuera de alcance
- Entrega de canjes con código de 6 dígitos (`#87`, HU-14).
- Resumen numérico del día ("Hoy: 23 sellos sumados · 2 canjes entregados") y progreso del cartón en `06c` (la API vigente no devuelve esos campos).
- Cambios en la API (los endpoints `#52` ya existen y están probados).
