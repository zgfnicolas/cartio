# Caché, PWA y la API dormida

## Capas de caché
```
Browser: caché HTTP de los assets + service worker (si se agrega)
  → TanStack Query (data en memory, por key)
    → CDN de Vercel (solo estáticos; /api/* pasa directo a Render)
      → API en Render → PostgreSQL
```
Cada capa con su duración e invalidación conocidas. Las respuestas con datos de un usuario no se cachean fuera de la memoria de TanStack Query.

## TanStack Query
```ts
// lib/query-client.ts
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,                 // evita refetch en cada montaje
      gcTime: 5 * 60_000,
      retry: (n, e) => n < 2 && isTransient(e),   // no reintentar 400, 401, 403, 404, 409
      refetchOnWindowFocus: false,       // en el celular, volver a la app no debería disparar todo
    },
  },
});
```
- `staleTime` por tipo de dato, no uno global para todo:
  - menú y ficha: minutos;
  - cartón de sellos: corto, e invalidado después de sumar un sello o canjear;
  - estado de un canje en la caja: corto, o `refetchInterval` mientras está pendiente.
- Las mutaciones invalidan solo las claves afectadas.
- El reintento ante un 401 lo maneja el cliente HTTP (un solo refresh compartido), no TanStack Query.
- Al cerrar sesión: `queryClient.clear()`, para que el próximo usuario del celular no vea datos del anterior.

## vercel.json (configuración de despliegue: proponer y confirmar)
- Next genera los assets con hash en `/_next/static/` y Vercel ya los sirve con caché inmutable: no hace falta un header propio.
- `sw.js` con `Cache-Control: no-cache`, para que un service worker nuevo llegue en la próxima carga.
- No hay rewrite de SPA a `index.html`: cada ruta de `app/` existe y la 404 es real (`not-found.tsx`).
- Los headers de seguridad (CSP derivada de los terceros que se usan, `X-Content-Type-Options`, `Referrer-Policy`) van en el mismo archivo (ver `web-compliance-readiness`).
- `apps/web/vercel.json` ya existe desde #31 con el rewrite `/api/*` (`routes` con `transforms` y `$API_ORIGIN` / `$PROXY_SECRET`). Leelo antes de proponer cambios. En #69 pasa al preset Next.js: conserva `routes` y deja `framework: null`, `buildCommand` y `outputDirectory` (ADR 0013). Desde #146 fija `installCommand: "npm ci --include=dev --ignore-scripts"`: con la carpeta raíz en `apps/web`, `husky` no se instala y el `prepare` de la raíz falla (`docs/deployment.md` › Vercel).

## PWA y service worker
Decidido en el ADR 0013: `app/manifest.ts` y un service worker propio en `public/sw.js`, sin librerías (se descartaron `vite-plugin-pwa` y Serwist).
- **Caché de la interfaz:** guarda `/_next/static/*` la primera vez que se usan (cache first) y precarga una página "Sin conexión". Las navegaciones van a la red y, si falla, muestran esa página.
- **API:** el service worker no intercepta `/api`: todo va siempre por red, sin nada del dominio offline (RNF-10).
- **Nunca cachear** el token QR (RN-03: un solo uso, 60 s) ni las respuestas de auth.
- **Actualización:** al haber una versión nueva, avisar "Hay una versión nueva" con un botón para recargar. No recargar solo en medio de un canje.
- **Manifest:** íconos de 192 y 512 px más la versión *maskable*, que son pendientes de docs/design.md.

## La API dormida
- La primera request después de 15 minutos puede tardar hasta un minuto.
- La UI lo dice después de unos segundos ("Estamos despertando el servidor…"), con una opción para esperar o volver (ver `ux-laws-react`).
- Al abrir la app se puede disparar un `GET /api/health` temprano, en paralelo con la carga del shell, para que la API vaya despertando.
- No uses `setInterval` en el cliente para mantener la API despierta: gasta batería y datos.

## Fallbacks por dominio
| Falla | Comportamiento |
|---|---|
| Mapa o tiles caídos | La vista Lista sigue funcionando; el mapa muestra su error con un link a la lista |
| Asistente de IA caído o con 429 de Groq | "El asistente no está disponible ahora"; el resto de la app no se entera |
| Storage caído | Comercios sin logos (iniciales sobre un tinte, docs/design.md) |
| API caída | Mensaje claro y reintento; sin datos inventados |
| Sin conexión | El shell abre; las pantallas que necesitan la API lo dicen. Sumar un sello y canjear requieren conexión |
