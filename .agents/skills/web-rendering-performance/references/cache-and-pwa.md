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
```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://<service>.onrender.com/api/:path*" },
    { "source": "/((?!assets/).*)", "destination": "/index.html" }
  ],
  "headers": [
    { "source": "/assets/(.*)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] },
    { "source": "/index.html", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
    { "source": "/sw.js", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] }
  ]
}
```
- Vite genera los assets con hash en `/assets/`: caché inmutable de un año.
- `index.html` con `no-cache` (revalida): un deploy nuevo llega en la próxima carga.
- Los headers de seguridad (CSP derivada de los terceros que se usan, `X-Content-Type-Options`, `Referrer-Policy`) van en el mismo archivo (ver `web-compliance-readiness`).
- `apps/web/vercel.json` ya existe desde #31 con el rewrite `/api/*` (`routes` con `transforms` y `$API_ORIGIN` / `$PROXY_SECRET`). Leelo antes de proponer cambios y sumá ahí los headers y el `outputDirectory: "dist"` cuando llegue Vite (#69).

## PWA y service worker
Hoy no hay una decisión tomada sobre el service worker. Si se agrega (`vite-plugin-pwa` es una dependencia nueva):
- **Precache solo del shell:** `index.html`, JS, CSS, fuentes e íconos. Así la app abre aunque la red esté mala.
- **API:** `NetworkOnly` para todo lo que tenga datos de usuario o cambie (sellos, canjes, QR, cuenta). Para el menú público se puede usar `StaleWhileRevalidate`, mostrando que es una versión guardada.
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
