# 13. Frontend con Next.js (App Router) como cliente de la API de Express

Fecha: 2026-12-05
Estado: Aceptada (#141; proxy verificado con el preset de Next el 2026-12-12 en #205)

## Contexto
La web estaba planificada con React + Vite + React Router (`docs/sad.md`, `docs/stack.md`) y todavía no tiene código. El equipo quiere usar Next.js. Lo que no cambia:
- **Express sigue siendo el único backend.** Next no accede a la base, no tiene reglas de negocio y no importa nada de `apps/api`. Lo único compartido es `packages/shared`.
- **La sesión (ADR 0004):** access token en memoria del navegador y refresh en una cookie `HttpOnly; SameSite=Strict` con `Path=/api/v1/auth`. El servidor de Next nunca ve la sesión.
- **Mismo sitio (ADR 0005):** Vercel reescribe `/api/*` hacia Render y agrega `X-Proxy-Secret`. #31 lo probó con `apps/web/vercel.json` (`routes` + `transforms`), incluido el SSE en vivo.
- **Render gratuito se duerme** y tarda cerca de un minuto en volver; la web avisa a los 3 s (RNF-10).

Lo que se verificó el 2026-12-04:
- **Turbopack**, el compilador por defecto de Next 16, no soporta condiciones propias de `exports` como `"@cartio/source"` (ADR 0012).
- **Los rewrites de `next.config` no agregan headers** al pedido hacia el destino.
- **App Router usa React Server Components** aunque no haya Server Actions. Desde diciembre de 2025 hubo varias ejecuciones remotas de código en RSC, en el optimizador de imágenes y en `next/og`. El mínimo sin avisos es next 16.4.5 y react 19.3.1.
- **La US 16** (#22) pide que la ficha tenga título y descripción para compartirla; WhatsApp y las redes leen el HTML sin ejecutar JavaScript.

## Opciones consideradas
1. Seguir con Vite + React Router.
2. Next.js App Router con servidor en Vercel, como frontend puro.
3. Next.js App Router con export estático (`output: 'export'`).
4. Next.js Pages Router.

## Decisión
Opción 2: Next.js App Router con servidor en Vercel, usado solo como frontend. Los datos salen siempre de la API de Express, y ~~el servidor de Next solo arma los metadatos de la ficha~~. **Ampliado por el ADR 0014 (#302):** también precarga datos públicos de `/` y de la ficha.

### Qué corre en el servidor y qué en el navegador
- **Servidor de Next:** el HTML de cada pantalla sin datos, y `generateMetadata` de la ficha (`/comercios/[slug]`). Pide el comercio al `GET` público de la API, directo a Render con `API_ORIGIN` y el header `X-Proxy-Secret`, con 2 s de tope y ~~caché de 1 h~~ sin caché desde #449: Next no reemplaza una respuesta guardada por un 404, y la ficha de un comercio desactivado (RN-24) seguía publicando sus datos. Si la API no responde a tiempo, usa un título y una descripción genéricos. La imagen es la portada del bucket público, sin `next/og`.
- **Navegador:** ~~todos los datos~~ los datos con sesión y todo lo interactivo, con TanStack Query y el cliente tipado de `packages/shared` (ADR 0011). Así RNF-10 sigue funcionando y la API ve la IP del usuario, no la de Vercel.
- **Pantallas con sesión** (cliente, comercio, admin): Client Components. El layout que exige sesión intenta el refresh al montar y, si no hay sesión, redirige al login. ~~No se protege ninguna ruta en el servidor: la seguridad real está en la API.~~ **Reemplazado por el ADR 0014 (#301):** `proxy.ts` redirige al login si falta la cookie indicadora de sesión. Es un chequeo optimista; la seguridad real sigue en la API.
- **Aclaración (#73):** el refresh al cargar no lo pide cada layout, sino `SessionProvider` (montado en `app/providers.tsx`), una vez por pestaña y solo si en ese navegador hubo un login (una marca sin secretos en `localStorage`), para no hacer un refresh por cada visitante. `RequireSession` espera ese resultado y, sin sesión, redirige al login. Detalle en `docs/sad.md` › Sesión en la web.
- **Librerías del navegador** (Leaflet, el lector de QR, `qrcode.react`, cámara, GPS): Client Components; el mapa y el lector con `next/dynamic` y `ssr: false`.

### Mitigaciones de seguridad
- ~~Sin Server Actions ni Route Handlers con lógica.~~ Sin Route Handlers con lógica. **Reemplazado en parte por el ADR 0014 (#302, #310):** los Server Actions se permiten solo en formularios públicos sin sesión.
- `images.unoptimized: true` y sin `next/og`.
- next y react al día: una versión con un aviso se reemplaza por la excepción de seguridad de `CONTRIBUTING.md`. Requiere *Dependabot alerts* y *security updates* activas en el repositorio antes del primer despliegue con Next: es un criterio de #69 (`docs/stack.md` › Riesgos).
- `API_ORIGIN` y `PROXY_SECRET` nunca llevan el prefijo `NEXT_PUBLIC_`.
- **Aclaración (#74):** `STORAGE_ORIGIN`, el origen de Supabase Storage, también es solo de servidor y nunca lleva el prefijo `NEXT_PUBLIC_`. `proxy.ts` lo suma a `img-src` y `connect-src` de la CSP, y a ninguna otra directiva, para mostrar la foto de perfil y subirla con la URL firmada; sin ella la CSP queda como estaba.
- **Aclaración (#97):** `proxy.ts` valida `NEXT_PUBLIC_MAP_TILES_URL` con `parseTileOrigin` (solo `https:` en producción, `http:` en desarrollo, host plano sin comodines ni credenciales, respaldo `https://tile.openstreetmap.org`) y suma ese origen únicamente a `img-src` para las teselas del mapa; `L.divIcon` usa solo clases de Tailwind sin atributos `style` inline.
- **El `slug` de `generateMetadata` viene de la URL**, así que se valida con el esquema de `packages/shared` y se pasa con `encodeURIComponent` antes de armar el pedido a la API. Si no es válido, la ficha responde con `notFound()` sin llamar a la API. Así nadie puede usar `../` para que el servidor llame a otra ruta con `X-Proxy-Secret`. La respuesta que se usa es la pública del comercio, sin datos personales.
- **Headers de seguridad** en todas las páginas: `Content-Security-Policy` con nonce (compatible con los scripts que agrega Next) y `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` y `Permissions-Policy` que permita solo cámara y geolocalización del propio sitio. Además, `Strict-Transport-Security` y `Cross-Origin-Opener-Policy: same-origin` (#69). Las respuestas de `/api/*` conservan los headers de la API (`Cache-Control: no-store` en las privadas) y el proxy no los pisa. La lista exacta y su prueba son criterio de #69.
- **Aclaración (#185):** `style-src` difiere por entorno. En producción es `'self' 'nonce-…'`, sin `'unsafe-inline'`. En desarrollo es `'self' 'unsafe-inline'`, sin nonce: el botón y los overlays de error de Next insertan `<style>` sin nonce y usan atributos `style`, y un nonce en la directiva hace que el navegador ignore `'unsafe-inline'`. `script-src` sigue con nonce en los dos. Lo decide `buildContentSecurityPolicy` con `isDev`.

- **Aclaración (#449):** `app/robots.ts`, `app/sitemap.ts` y `app/llms.txt/route.ts` son archivos para buscadores, sin reglas de negocio ni datos de sesión. El sitemap lee solo el listado público; `llms.txt` es texto fijo.

### Proxy de `/api`
- **Vercel:** se mantiene `apps/web/vercel.json` con `routes` + `transforms`, resuelto por la CDN, sin invocar funciones de Next. Con el preset de Next.js se verificó el 2026-12-12 en `cartio-dev.vercel.app` (#205, que absorbió #146): el header llega, `/api/health/ready` responde y un `X-Proxy-Secret` mandado por el navegador no pisa el del proxy. El SSE se prueba en #101. Si algún día falla, se pasa a `proxy.ts` con un ADR nuevo.
- **Local:** rewrite de `next.config.ts` a `http://localhost:3000`, solo en desarrollo (sin secreto).
- **Descartado:** un Route Handler que hace `fetch` (mantiene viva una función por cada stream y obliga a reenviar cookies a mano) y `proxy.ts` como primera opción (cada pedido a `/api` pasaría por el servidor de Next).
- **Aclaración (#69):** `proxy.ts` existe, pero solo para los headers de seguridad: es el único lugar donde Next 16 arma la CSP con un nonce por pedido. Su `matcher` excluye `/api`, `/_next/static`, `sw.js`, `offline.html`, el manifest y los íconos, así que no reenvía ni toca ningún pedido a la API. ~~Ni protege rutas~~: desde #301 también redirige al login las pantallas con sesión (ADR 0014). Costo: todas las páginas se renderizan por pedido (el layout raíz llama a `connection()`), sin HTML estático.

### `packages/shared`
La web consume el `dist` compilado, igual que la API en producción. En desarrollo, `npm run dev` corre `tsc -b --watch` sobre `shared` al lado de `next dev`; en Vercel, el build compila `shared` antes de `next build`. El cierre del ADR 0012 sobre Vite queda sin efecto.

### PWA
`app/manifest.ts` y un service worker propio en `public/sw.js`: guarda `/_next/static/*` al usarlos, sirve una página "Sin conexión" precargada cuando falla una navegación y no intercepta `/api`, que va siempre por red (RNF-06, RNF-10). Solo guarda una lista cerrada de rutas (`/_next/static/*` y la página "Sin conexión"): nunca respuestas de la API ni pantallas con sesión, así que no puede quedar un dato de un usuario para otro. Su alcance es `/`.

### Asistente de IA
El chat lee el SSE con `fetch` (`POST` con `Authorization`) y un parser propio sobre `ReadableStream`. Los eventos se validan con los esquemas Zod de `packages/shared` (ADR 0011). La API, el agente y Groq no cambian.
- **Descartado:** Vercel AI SDK (`useChat`). Obliga a la API a hablar su protocolo "UI Message Stream", suma dos dependencias y está pensado para conversaciones con historial, que RN-31 descarta.

### Rutas y nombres
Las carpetas de `app/` que forman la URL van en español (`app/verificar-email`, `app/comercios/[slug]`), como excepción del ADR 0009: la URL es texto que lee una persona, y las rutas de los mails ya salen de `webPaths`. Los grupos de rutas (`(customer)`, `(merchant)`), los componentes, los hooks y `lib/` siguen en inglés.

### Herramientas
- **Fuentes:** `next/font/google`, servidas desde el propio sitio.
- **Desarrollo:** web en `:5173` (`next dev -p 5173`); `npm run dev:https` (`next dev --experimental-https`, con mkcert) para probar cámara y GPS desde el celular.
- **Variables públicas:** `NEXT_PUBLIC_*`, horneadas en el build. Sin URL de API configurable: `/api/v1` es una constante.
- **ESLint:** `@next/eslint-plugin-next` sumado a la configuración de la raíz.
- **Tests:** Vitest para Client Components, hooks, el cliente HTTP, el parser del SSE y `generateMetadata`; los Server Components no tienen lógica y los cubre Playwright con `next build && next start -p 5174`.
- **Versiones:** la vigente de cada librería está en `docs/stack.md` › Web (next 16.4.6 al 2026-12-04).

## Motivos
- **Frente a Vite:** Next resuelve la vista previa de la ficha (US 16) sin servidor propio, y el ruteo, el code splitting y las fuentes vienen resueltos.
- **Frente al export estático:** sin servidor no hay metadatos por comercio, y la ficha tendría que ser `/comercio?slug=…`.
- **Frente a Pages Router:** está en mantenimiento; la documentación y las librerías apuntan a App Router.
- **Datos en el navegador:** con SSR contra Render dormida la página quedaría en blanco hasta un minuto, sin el aviso de RNF-10, y los límites por IP verían la IP de Vercel.

## Consecuencias
- (+) La US 16 se cumple sin que la API dormida frene la página.
- (+) La API, sus tickets, `packages/shared` y el ADR 0004 no cambian.
- (+) Menos dependencias: se van `react-router`, `vite-plugin-pwa`, `@vitejs/plugin-basic-ssl`, `@tailwindcss/vite` y los tres paquetes de Fontsource.
- (−) Hay un servidor de Next expuesto, con avisos de seguridad casi todos los meses: hay que actualizarlo seguido.
- (−) `PROXY_SECRET` vive también en el servidor de Next (lo usa `generateMetadata`), no solo en la CDN. Si alguien compromete Next, puede leerlo y llamar a Render salteando el proxy. Si eso pasa, o ante la duda, se rota: se cambia a la vez en Vercel y en Render y se vuelven a desplegar los dos (`docs/deployment.md`). Usar un secreto aparte para los `GET` públicos exigiría cambiar la API, y queda fuera de este ADR.
- (−) ~~El proxy con el preset de Next queda sin verificar hasta #146.~~ Verificado en #205; falta el SSE, en #101.
- (−) Un proceso más en desarrollo (`tsc -b --watch` de `shared`).
- (−) HTTPS en desarrollo depende de un flag experimental de Next.
- (−) Una excepción del ADR 0009 para los segmentos de ruta.
- Los ADR 0009, 0010 y 0012 llevan una nota que remite a este. El plan de #31 (`docs/plans/31-deployed-skeleton.md`) decía que en #69 `vercel.json` pasaría a la salida de Vite: lo reemplaza este ADR.
