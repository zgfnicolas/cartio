# apps/web

PWA de Cartio: Next.js (App Router) + React + TypeScript, Tailwind CSS 4 + shadcn/ui, TanStack Query, Leaflet. Estilo y tokens: docs/design.md. Decisión y límites: docs/adr/0013-nextjs-frontend.md.

La base y la PWA las armó #69 (docs/plans/69-web-base-and-pwa.md).

**Solo frontend.** No accede a la base, no tiene reglas de negocio y no importa nada de `apps/api`. Los datos salen de la API de Express, con el cliente tipado de `packages/shared` (ADR 0011).

```
app/                 # rutas: las carpetas que forman la URL van en español (verificar-email, comercios/[slug]);
                     # los grupos, en inglés: (public), (customer), (merchant), (admin). También manifest.ts e icon.svg
├── page.tsx             # portada: 10 comercios y 10 platos destacados (RN-47, #446); redirige las URL viejas
├── comercios/page.tsx   # listado y mapa de comercios con filtros en URL, "Cerca tuyo" y ?view=map (#75, #95, #97)
├── platos/page.tsx      # catálogo de platos con filtros en URL (#446)
├── comercios/[slug]/    # ficha pública con menú, horarios, reseñas y generateMetadata (#76, #77)
├── ingresar/            # login con la barra "Iniciar sesión | Crear cuenta" (#73, #198)
├── registrarse/         # registro con aceptación de términos y "Revisá tu email" (#72, #198)
├── verificar-email/     # verificación del email: con #token=, la contraseña (#72)
├── terminos-y-privacidad/ # términos de uso y política de privacidad, estática (#72)
├── recuperar-contrasena/ # pedir el enlace y, con #token=, la contraseña nueva (#73)
├── definir-contrasena/  # bienvenida del dueño: contraseña nueva con el enlace del mail (#73)
├── perfil/              # perfil del usuario: nombre, foto y accesos (#74, #198)
│   ├── baja/            # baja del Usuario, en su propia pantalla (#74, #198)
│   └── resenas/         # Mis reseñas y edición durante 48 h (#83)
│       └── [reviewId]/editar/ # edición de una reseña propia (#83)
├── resenas/nueva/       # formulario guiado desde una visita confirmada (#83)
├── mi-qr/               # Mi QR del cliente verificado, renovado cada 30 s, con la espera y el éxito de la visita (#79, #207)
├── escanear/            # escanear el QR del comercio con cámara, ubicación precisa y zxing-wasm (#80)
├── mis-sellos/          # cartones por comercio e historial paginado de visitas del cliente (#81, #82)
├── canjes/[redemptionId]/ # código de canje, cuenta regresiva, entrega y cancelación del cliente (#82)
├── caja/                # selector de comercio y Modo caja: QR del cliente (#85) y QR del comercio (#86)
├── not-found.tsx        # 404 con el estilo de Cartio
├── error.tsx            # error de código en una página: "Algo salió mal" con "Reintentar" (#185)
└── global-error.tsx     # error del layout raíz, con su propio <html> y los estilos globales (#185)
proxy.ts             # CSP con nonce por pedido y redirect al login de las rutas con sesión (ADR 0014); no toca /api
next.config.ts       # headers fijos, imágenes sin optimizar y rewrite de /api solo en desarrollo
src/
├── features/        # todavía no existe: explore, merchant, stamps, reviews, assistant, dashboard
├── components/ui/   # componentes base (botón, badge, tarjeta, esqueleto, campo, input, diálogo, estado vacío, chip,
│                    # banner, barra segmentada y hoja inferior); ver abajo
├── components/navigation/ # AppShell, las barras de navegación (#186) y el pie de la app (#187); ScreenHeader, el "←" y título de segundo nivel
├── components/auth/ # marco y pantallas de sesión (registro, verificación, login, recuperación, bienvenida),
│                    # el aviso de verificación y RequireSession; su estado y sus hooks, en lib/auth/.
│                    # Ver "Sesión"
├── components/merchants/ # listado de comercios, tarjetas con logo y distancia, diálogo de ubicación, hoja de filtros, mapa Leaflet y selector LocationPicker (#75, #95, #97, #98, #198)
├── components/merchant-profile/ # ficha pública del comercio: cabecera, horarios, menú, reseñas paginadas, denuncia de reseñas y 404 (#76, #77, #84)
├── components/profile/ # el perfil (tarjeta, nombre y accesos), la baja y el avatar; su lógica, en lib/profile/ y lib/images/
├── components/reviews/ # creación, edición y gestión de reseñas verificadas (#83); sus contratos y subidas, en lib/reviews/
├── components/stamps/  # Mi QR del cliente (#79), lector del QR del comercio (#80) y Mis sellos: cartones e historial con inicio de canje (#81, #82); su lógica, en lib/stamps/
├── components/redemptions/ # código de canje grande, vista entregada (04e) y pantalla /canjes/[redemptionId] (#82); su lógica, en lib/redemptions/
├── components/cashier/  # selector de comercio y Modo caja: QR del cliente (#85) y QR del comercio (#86); su lógica, en lib/cashier/
├── components/error-screen.tsx # la pantalla "Algo salió mal" de error.tsx y global-error.tsx (#185)
├── lib/             # cn, headers de seguridad, contact.ts (contacto de privacidad), routes.ts (rutas propias,
│                    # merchantPath, redemptionPath y safeNextPath), merchant-labels.ts, api/ (cliente HTTP tipado,
│                    # sesión en memoria, reintentos y errores), auth/ (SessionProvider, useSession, useCurrentUser,
│                    # useFragmentToken), merchants/ (filtros Zod en URL, formateo de distancia, utilidades/viewport y selector del mapa, useUserLocation, useMerchantsList, useNearbyMerchantsList y useMerchantMap), reviews/ (denuncias de reseñas y gestión de reseñas verificadas), merchant-profile/
│                    # (metadatos en servidor, formateadores y hooks de perfil/menú/reseñas), images/ (preparar la
│                    # foto y subirla a Storage), profile/ (nombre, foto y baja), cashier/ (useMerchantMemberships, useCashierCheckout, useMerchantQr), stamps/ (useCustomerQr, parseMerchantQrToken, requestPreciseLocation, useScanMerchantQr, useStampCards, useVisitHistory y format-stamp-dates.ts) y redemptions/ (format-redemption.ts y hooks de canjes); después, el lector del SSE
└── styles/          # globals.css con los tokens (@theme)
public/              # sw.js (service worker propio), offline.html, icons/ y zxing_reader.wasm (copiado por copy:wasm en dev, dev:https y build)
test/                # setup de Vitest, el servidor de MSW, el helper de axe (axe.ts) y los de sesión (session.tsx, profile.ts) y el de imágenes (images.ts)
e2e/                 # tests de Playwright, la API simulada (public-api.ts) y la sesión simulada (session-api.ts); se configuran en playwright.config.ts
```

- **Servidor y navegador:** lo que no necesita sesión se resuelve en el servidor (listado, ficha, redirect de las rutas con sesión y los formularios públicos); las pantallas con sesión, el mapa y el lector de QR corren en el navegador. Ver [Qué corre en el servidor y qué en el navegador](#qué-corre-en-el-servidor-y-qué-en-el-navegador).
- **Server Actions:** solo en formularios públicos sin sesión, con `useActionState`: `/sumar-comercio` (`app/sumar-comercio/actions.ts`) y los de contraseña (`src/lib/auth/password-actions.ts`). Ver ADR 0014.
- **Prohibido:** Route Handlers con lógica, el optimizador de `next/image` (`images.unoptimized: true`) y `next/og`.
- **Variables:** solo `NEXT_PUBLIC_*` llega al navegador. `API_ORIGIN`, `PROXY_SECRET` y `STORAGE_ORIGIN` son solo de servidor.
- **`packages/shared`:** la web usa su `dist`. `npm run dev` lo recompila con `tsc -b --watch` al lado de `next dev`.

En desarrollo, la web corre en `http://localhost:5173` y un rewrite de `next.config.ts` reenvía `/api` a `http://localhost:3000`, como hace Vercel en producción. Para probar la cámara y el GPS desde un celular: `npm run dev:https` (`next dev --experimental-https`, con un certificado de mkcert que hay que instalar en el celular). Los certificados quedan en `apps/web/certificates/` y no se suben al repositorio (`.gitignore`).

## Qué corre en el servidor y qué en el navegador

La web es solo frontend (ADR 0013). Todo lo que no necesita sesión se resuelve en el servidor de Next (ADR 0014); todo lo que sí la necesita corre en el navegador, porque el access token vive solo en memoria y el servidor de Next no ve la sesión (ADR 0004).

| Qué | Dónde corre | Cómo | Archivos |
|---|---|---|---|
| Portada (`/`) | Servidor | Server Component que pide los destacados con un tope de 2 s y los hidrata en TanStack Query; si la API no contesta a tiempo, el navegador los pide | `app/page.tsx`, `src/components/home/home-prefetch.tsx` |
| Catálogos (`/comercios` y `/platos`) | Servidor | Igual, con la primera página de cada listado y los filtros de la URL; el aviso de servidor dormido es el de siempre (RNF-10) | `app/comercios/page.tsx`, `app/platos/page.tsx`, `src/components/merchants/merchants-prefetch.tsx`, `src/components/menu-catalog/menu-items-prefetch.tsx` |
| Ficha del comercio (`/comercios/[slug]`) | Servidor | Igual, con el perfil, el menú y las reseñas; además `generateMetadata` | `app/comercios/[slug]/page.tsx`, `src/components/merchant-profile/merchant-profile-prefetch.tsx` |
| Rutas con sesión (`/mis-sellos`, `/panel`, `/caja`…) | Servidor | `proxy.ts` redirige con `307` al login si falta la cookie indicadora, antes de renderizar; `RequireSession` y la API siguen decidiendo | `proxy.ts`, `src/lib/auth/route-protection.ts` |
| Alta de comercio (`/sumar-comercio`) | Servidor | Server Action con `useActionState`; funciona sin JavaScript | `app/sumar-comercio/actions.ts` |
| Recuperar y definir la contraseña | Servidor | Server Actions con `useActionState`; React Hook Form valida primero en el navegador | `src/lib/auth/password-actions.ts` |
| Pantallas y formularios con sesión (reseñas, perfil, menú, panel, Modo caja, admin) | Navegador | Client Components con el cliente tipado y el access token en memoria | `src/components/**`, `src/lib/api/client.ts` |
| Mapa, lector de QR, cámara y GPS | Navegador | `next/dynamic` con `ssr: false` | `src/components/merchants/`, `src/components/stamps/` |

Los números (medidos en `develop` el 2026-12-20):

- **36 de los 37** archivos `page.tsx` y `layout.tsx` de `app/` son Server Components. La única excepción es `app/perfil/resenas/[reviewId]/editar/page.tsx`. Las otras páginas montan una pantalla de cliente, y varias son `async` solo para leer `params`.
- **97 de los 126** componentes de `src/components` llevan `'use client'`: son las pantallas con sesión, el mapa, el lector de QR y los formularios. Que haya muchos es lo esperado, no un descuido: son las hojas del árbol, no las páginas.
- **3 Server Actions**, todos públicos y sin sesión: `submitMerchantOnboarding`, `requestPasswordRecovery` y `setPassword`.

**Por qué los formularios con sesión no son Server Actions:** un Server Action corre en el servidor de Next, que no tiene el access token (ADR 0004). Para usarlo habría que mandarlo desde el navegador en cada envío y que pase por ese servidor, lo que agranda la superficie de ataque. Es una decisión de arquitectura que se toma con su propio ADR, no un cambio de formulario.

**Un formulario nuevo:** si es público y sin sesión, un Server Action con `useActionState` (copiá `src/lib/auth/password-actions.ts`: valida con `@cartio/shared`, llama a la API con `serverApiPost` y devuelve el estado). Si necesita sesión, React Hook Form y el cliente tipado.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` (raíz) | Compila `packages/shared` y levanta `shared` en modo watch, la API (`:3000`) y la web (`:5173`) |
| `npm run dev:https` (raíz) | Igual, con la web en `https://localhost:5173` |
| `npm run build -w apps/web` | Copia `zxing_reader.wasm` (`scripts/copy-qr-wasm.mjs` vía `copy:wasm`), compila `packages/shared` y corre `next build` (lo mismo que corre Vercel) |
| `npm run start -w apps/web` | Sirve el build en `:5173`, sin rewrite de `/api` |
| `npm test -w apps/web` | Vitest en dos proyectos: `node` (`vmThreads`, tests sin navegador) y `jsdom` (`forks`, componentes, hooks y DOM); MSW hace fallar cualquier pedido sin handler. Para iterar rápido desde la raíz: `npm run test:web:changed` |
| `npm run test:e2e -w apps/web` | Playwright: compila la web, la levanta en `:5174` y verifica en el Chrome instalado que las pantallas públicas no se desborden a lo ancho y que las públicas y con sesión sean accesibles (axe, un `h1`, 44 px). Simula la API, sin Docker |

## Componentes base

En `src/components/ui/`, escritos a mano sobre los componentes `new-york` de shadcn/ui y adaptados a docs/design.md (borde de 2 px, sombra dura, hover que sube, active que baja). Cada uno vive al lado de su `*.test.tsx`.

- `Button` (variantes `default`, `secondary`, `blue`, `destructive`; tamaños `default` y `cashier`; `asChild`; `loading` solo desde Client Components), `Badge`, `Card`, `Skeleton`.
- `Field` + `FieldLabel` + `Input` + `FieldDescription` + `FieldError`: el campo conecta `id`, `aria-describedby` y `aria-invalid` solo. `<Field error={errors.email?.message}>` sirve con React Hook Form.
- `EmptyState` (estado vacío centrado, con ícono o número y acción opcional), `Chip` y `RemovableChip` (filtros), `Banner` (avisos con ícono: `info`, `neutral`, `success`, `warning`, `error`), la barra segmentada (`SegmentedTabs` para pestañas y `SegmentedNav` para enlaces) y `BottomSheet` (hoja inferior en el celular, diálogo centrado desde `sm`). Detalle y reglas de uso en docs/design.md.
- `Dialog` sobre Radix. Necesita `StyleNonce` (ya montado en `app/layout.tsx`) para que la CSP deje pasar el `<style>` que inserta al trabar el scroll.
- El foco lo dibuja la regla global `:focus-visible` de `globals.css`: un componente nuevo no lleva su propio `outline-none` (`focus-ring.test.ts` lo verifica).
- Textos de más de un tamaño propio (`text-display`, `text-h1`) se combinan con `cn()`, que ya los conoce.

**Accesibilidad en un test.** `expectNoAxeViolations` corre axe-core sobre un elemento y lanza un error con las reglas que falla:

```tsx
import { render } from '@testing-library/react';
import { expectNoAxeViolations } from '../../../test/axe';

it('no tiene violaciones de accesibilidad', async () => {
  const { container } = render(<Button>Guardar</Button>);
  await expectNoAxeViolations(container);
});
```

jsdom no calcula colores ni tamaños, así que `color-contrast` y `target-size` están apagadas en ese helper: se miden en Chrome (`e2e/accessibility.spec.ts`, que inyecta `axe-core`). Para un diálogo abierto, pasá `document.body`, porque Radix lo monta en un portal.

## Cliente HTTP

Todo pedido a la API sale por `apiClient` (`src/lib/api/`), nunca con `fetch` suelto (plan: docs/plans/71-web-http-client.md). La única excepción es la subida de la foto a la URL firmada de Storage (`src/lib/images/upload-to-signed-url.ts`): es otro origen y va sin sesión. Las rutas van sin el prefijo `/api/v1`.

```ts
import { apiClient } from '@/lib/api/client';

// Los esquemas salen de `@cartio/shared`: `request` para el cuerpo, `response` para la respuesta.
const profile = await apiClient.get('/me', { auth: true, response: profileResponseSchema });
await apiClient.patch('/me', {
  auth: true,
  request: updateProfileRequestSchema,
  body,
  response: profileResponseSchema,
});
```

- **Métodos:** `get`, `post`, `put`, `patch` y `delete`. Con `request` y `body`, el cuerpo se valida antes de salir (si no cumple, falla con `validation_failed` sin tocar la red). Con `response`, la respuesta se valida y se tipa; si no cumple, falla con `invalid_response`. Los esquemas son los de `packages/shared`.
- **`auth: true`:** manda el access token (vive solo en memoria, `session.ts`). Si la API contesta `401 unauthenticated`, renueva la sesión una sola vez y repite el pedido; si el refresh también falla, borra el token y avisa por `session.onSessionExpired`. Un 401 de `/auth/login`, `/auth/refresh` o `/auth/logout` nunca dispara un refresh.
- **Refresh único:** una rotación usada dos veces cierra todas las sesiones, así que hay un solo refresh en curso por pestaña y, entre pestañas, un candado de Web Locks. La sesión al cargar la recupera `SessionProvider`, solo si hubo un login (ver Sesión): una pantalla no llama a `session.refreshSession()` ni pega a `/auth/refresh`.
- **Errores:** todo falla con `ApiError` (`status`, `code`, `requestId`; `status` 0 si no hubo respuesta). Mostrá `errorMessage(error.code, error.status)`, nunca el `title` de la API. TanStack Query no reintenta un `ApiError`: ya reintentó el cliente.
- **Reintentos (RNF-10):** ante `502`, `503`, `504` o un corte de red. Un `GET` o `HEAD` se reintenta siempre; el resto (`POST`, `PUT`, `PATCH`, `DELETE`), solo ante un `502` o `503` sin problem+json, porque ahí el pedido no llegó a la API: un `504` o un corte de red pudieron haberse aplicado. Hasta 90 s en total (el techo es de 12 intentos; cubre el arranque en frío de Render, que tarda más de 60 s, #300), con espera exponencial con jitter y tope de 15 s, o el `Retry-After` en segundos. Se cancela con el `signal`. Si se agotan: `server_waking` o `network_error`.
- **Aviso:** pasados 3 s sin respuesta, `ServerWakeNotice` (montado en `app/providers.tsx`) muestra "Estamos despertando el servidor… Puede tardar cerca de un minuto." en una región `role="status"`, y lo saca cuando terminan todos los pedidos lentos.
- **Un `code` nuevo de la API:** sumalo a `ServerErrorCode` y a `messagesByCode` en `src/lib/api/error-messages.ts` (el compilador lo exige); sin eso se muestra el mensaje genérico de su status.

## Sesión

La sesión vive solo en el navegador (ADR 0004): el access token en memoria (`src/lib/api/session.ts`) y el refresh en una cookie HttpOnly que la web no puede leer. El servidor de Next no la ve; solo mira una cookie indicadora sin secretos para redirigir al login las rutas con sesión (ver Rutas con sesión, ADR 0014; plan: docs/plans/73-login-logout-and-recovery.md).

```tsx
import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';

const { status, login, logout } = useSession(); // 'checking' | 'authenticated' | 'visitor'
const { data: profile } = useCurrentUser(); // GET /me, solo con sesión
```

- **`SessionProvider`** está montado en `app/providers.tsx`, dentro del `QueryClientProvider`. Arranca siempre en `checking`, también en el navegador, para que el HTML del servidor y la hidratación coincidan.
- **Recuperar la sesión al cargar:** el login guarda en `localStorage` una marca sin secretos (`cartio:session-hint`). Al cargar, solo si está, se pide un refresh; así un visitante no hace un `POST /auth/refresh` ni ve el aviso de servidor dormido. La marca la borran el logout, un refresh con 401 y `onSessionExpired`. Sin `localStorage` (modo privado de algunos navegadores) la sesión no se recupera al recargar.
- **`logout()`** borra el token, la marca y la caché de TanStack Query solo si la API respondió `204` (o `401`: la sesión ya no existía). Ante un error de red o un 5xx no borra nada y rechaza con el `ApiError`: la cookie seguiría viva y al recargar la sesión volvería.
- **`clearLocalSession()`** hace lo mismo sin llamar a la API. Es para después de definir o recuperar la contraseña, cuando la API ya cerró todas las sesiones.
- **Baja (#74):** `useDeactivation` (`src/lib/profile/`) llama a `POST /me/deactivate`; con `204` avisa con `onDeactivated` y recién después llama a `clearLocalSession()`. `DeactivationScreen` (`/perfil/baja`, #198) usa ese aviso para mostrar «Te diste de baja» por encima de `RequireSession` (con `flushSync`): sin eso, al quedar sin sesión saltaría la redirección al login.
- **Entre pestañas:** un `BroadcastChannel('cartio-session')` avisa `login` y `logout`. Al recibir `logout`, la pestaña borra su token y su caché; al recibir `login`, pide un refresh (Web Locks ya los turna). No es una barrera de seguridad: evita mostrar datos de una sesión cerrada.
- **La caché nunca mezcla Usuarios:** se descarta al ingresar, cuando la sesión vence y cuando el token pasa a ser de otro Usuario (se compara el `sub` del JWT, sin verificarlo: solo decide qué datos mostrar). Un refresh del mismo Usuario la conserva. El login va con el mismo candado de Web Locks que el refresh (`refreshLockName`), así no se cruza con la rotación de otra pestaña.
- **Registro y verificación (#72):** `/registrarse` muestra siempre "Revisá tu email", exista o no el Usuario (la API no lo revela). El enlace del mail abre `/verificar-email`, que pide la contraseña y verifica el email en un paso (RN-22). Mientras el email no esté verificado, `EmailVerificationNotice` (debajo del encabezado del `AppShell`, solo para clientes) lo avisa y permite reenviar el enlace, con 60 s de espera entre pedidos.
- **`RequireSession`** (`src/components/auth/require-session.tsx`) envuelve las pantallas que exigen sesión: un esqueleto con `aria-busy` mientras dura `checking` y, sin sesión, `router.replace` a `/ingresar?next=<ruta actual>`.
- **Volver después del login:** `safeNextPath(next)` (`src/lib/routes.ts`) solo acepta una ruta relativa del mismo sitio (empieza con `/`, no con `//` ni `/\`); cualquier otra cosa vuelve a `/`. El formulario usa `useSearchParams`, así que va dentro de `<Suspense>`.
- **Enlaces de los mails:** el token viaja en el fragmento (`#token=…`). `useFragmentToken()` lo lee una vez en el navegador, lo valida con `opaqueAuthTokenSchema` y lo borra de la URL con `history.replaceState`, conservando el estado de Next. Devuelve `reading`, `absent`, `invalid` o `valid`. Un token con buena forma pero usado o vencido recién se detecta al enviar el formulario: la API no tiene cómo consultarlo sin consumirlo. Las páginas con token llevan `robots: { index: false }`.
- **Rutas:** las propias de la web van en `routes` (`src/lib/routes.ts`), junto con las de los mails (`webPaths` de `packages/shared`); no se escriben strings sueltos.
- **Probar en local:** la API necesita `JWT_SECRET` (ver el README de `apps/api`); sin él, login y refresh responden `503 sessions_not_configured`. Los cupos del rate limit viven en memoria de la API y se reinician al reiniciarla. En local todos los pedidos llegan a la API con la IP del proxy de Next, así que el cupo por IP es uno solo para todos los usuarios.

## Imágenes

La foto de perfil (#74, plan: docs/plans/74-profile-and-deactivation.md) es la primera imagen que sube la web; las fotos de reseñas (#62) y las del comercio van a reutilizar la subida firmada y `STORAGE_ORIGIN`; el ajuste de la imagen es propio de cada caso.

- **`prepareImage`** (`src/lib/images/prepare-image.ts`): el celular reduce la imagen antes de subirla (RN-17). Acepta JPG, PNG o WebP (otro tipo falla con `invalid_image` sin decodificarla), respeta la orientación de la cámara, recorta al cuadrado centrado y la deja de 512 px (una imagen más chica no se agranda), y la codifica en WebP o, si el navegador no puede (Safari), en JPEG. Si pasa los 2 MB, falla. Es solo para el avatar: las fotos de reseñas (#62) sumarán su propio ajuste. En los tests se arma con `createImagePreparer` y un decodificador y un canvas falsos (jsdom no dibuja): `test/images.ts` trae uno listo.
- **Subida en tres pasos** (`useProfilePhoto`): `POST /me/photo/upload-url` (la API elige la ruta y cobra el cupo, RNF-08); `PUT` del archivo a la URL firmada de Supabase Storage (`uploadToSignedUrl`, `src/lib/images/upload-to-signed-url.ts`: otro origen, solo `https:` (`http:` en desarrollo), sin `Authorization` ni cookies y sin reintentos; cualquier fallo es `storage_unavailable`); y `PUT /me/photo` con la ruta, que verifica el archivo y devuelve el perfil. Un error en el paso 2 o 3 no se reintenta solo, para no gastar cupo.
- **Mostrar la foto:** con `<img>` (`UserAvatar`), no con `next/image`: la imagen ya llega reducida y así no se usa la optimización de Vercel. Sin foto, o si la URL no carga, se ve la inicial del nombre.
- **`STORAGE_ORIGIN`** (solo de servidor; ejemplo en `apps/web/.env.example`): el origen de Supabase Storage (`https://<proyecto>.supabase.co`, sin ruta ni barra final). `proxy.ts` lo suma a `img-src` y `connect-src` de la CSP, y a ninguna otra directiva; `parseStorageOrigin` descarta lo que no sea un origen `https:` pelado (`http:` solo en desarrollo). Sin ella, o con un valor inválido, la CSP queda sin Storage: la foto no se sube (se ve igual si está en `*.supabase.co`, que `img-src` ya permite para las fotos públicas desde #75), y el resto del perfil funciona. En Vercel se carga en Preview y en Production (docs/deployment.md).

## Rutas con sesión

- **Redirect en el servidor (#301, ADR 0014):** `proxy.ts` manda a `/ingresar?next=<ruta>` (307) cualquier pedido a una ruta de `protectedPathPrefixes` (`src/lib/auth/route-protection.ts`) si falta la cookie `__Host-cartio-session`. La emite la API junto con el refresh; no tiene secretos y puede estar vencida: es un chequeo optimista y `RequireSession` y la API siguen decidiendo.
- **Una pantalla nueva con sesión:** montá `RequireSession` y sumá su prefijo a `protectedPathPrefixes`. `route-protection.test.ts` recorre `app/` y falla si una pantalla con `RequireSession` queda sin cubrir.
- **Probarlo:** `curl -i http://localhost:5173/mis-sellos` sin cookie devuelve `307` a `/ingresar?next=%2Fmis-sellos`; después de iniciar sesión por la UI, DevTools › Application › Cookies muestra `__Host-cartio-session` (`Path=/`, `HttpOnly`, `SameSite=Lax`). Safari no acepta cookies `__Host-` en `http://localhost`: ahí usá `npm run dev:https` o Chrome/Firefox.

## Service worker y headers

- **Service worker** (`public/sw.js`): se registra solo en producción. Guarda `/_next/static/*` al usarlos y precarga `offline.html`; nunca guarda páginas ni intercepta `/api`. Para publicar un cambio de lógica del SW, subí `VERSION` en `sw.js`: la caché vieja se borra al activarse.
- **CSP:** la arma `proxy.ts` con un nonce nuevo por pedido, y Next lo pone en sus scripts. Por eso todas las páginas se renderizan por pedido (`connection()` en el layout raíz). Un script o estilo inline propio necesita el nonce (`(await headers()).get('x-nonce')`). En desarrollo `style-src` lleva `'unsafe-inline'` sin nonce, para las herramientas de Next (#185, ADR 0013): un estilo sin nonce pasa en `next dev` y la CSP recién lo bloquea en producción, así que probalo con `next build && next start`. Un origen nuevo (teselas del mapa con `NEXT_PUBLIC_MAP_TILES_URL`, respaldo OpenStreetMap) se suma en `src/lib/security-headers.ts` y `proxy.ts`, con su test; el de Supabase Storage entra por `STORAGE_ORIGIN` (ver Imágenes).
