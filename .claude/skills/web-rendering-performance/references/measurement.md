# Medición, antipatrones y Definition of Done

## Objetivos
Core Web Vitals "buenos" al p75: **LCP ≤ 2,5 s · INP ≤ 200 ms · CLS ≤ 0,1**, en celular, por pantalla (listado, ficha, mapa, cartón, caja).

## Cómo medir sin servicios pagos
- **Laboratorio:** Lighthouse y el panel Performance de Chrome con throttling de CPU 4× y red 4G lenta, sobre el build de producción (`next build` + `next start -p 5173`) o la vista previa de Vercel; nunca sobre el servidor de desarrollo. Sirve para regresiones, no como objetivo.
- **Celular real:** depuración remota de Chrome en un Android de gama media para los flujos de la demo.
- **Campo (opcional):** la librería `web-vitals` (dependencia nueva) mandando las métricas con `navigator.sendBeacon` a un endpoint propio de la API, agrupadas por ruta como plantilla (`/merchants/:slug`), sin datos personales. Proponelo solo si hay usuarios reales.
- **Atribución:** para un INP malo, el panel Performance (long tasks, Long Animation Frames) dice qué handler bloqueó. Para el LCP, qué elemento fue y qué fase dominó (TTFB, carga del recurso o render).
- En la API, `Server-Timing` (db, ia, total) hace visibles los tramos lentos en DevTools.

## Pruebas de falla (antes de la demo)
- API dormida (primer request de la mañana).
- Groq lento o con 429.
- Storage caído.
- Sin conexión a mitad de un canje.
- CPU 4× más lenta.
- Red 4G lenta.
- Permiso de cámara o de ubicación negado.

## Antipatrones
Todo en un solo chunk · Leaflet o el lector de QR en el chunk de entrada · lazy de lo que se ve al entrar · barrels que arrastran librerías · prefetch de todo en el celular · imágenes originales de Storage sin achicar · imágenes sin dimensiones · lazy en la imagen principal · fuentes desde un CDN externo · todos los pesos de una fuente · `staleTime: 0` en todo · `refetchOnWindowFocus` disparando la pantalla entera · datos de usuario en el service worker · el token QR cacheado · `index.html` con caché larga · recargar solo en medio de un canje · `setInterval` para mantener viva la API · fallback que inventa datos · medir sobre el servidor de desarrollo · Lighthouse 100 como objetivo · optimizar sin medir.

## Definition of Done
**Carga**
- Rutas pesadas en su chunk; lo pesado por interacción con lazy; peso de cada dependencia nueva conocido.
- Imágenes con dimensiones y del tamaño que se muestra; fuentes con solo los pesos usados.

**Caché**
- `staleTime` por tipo de dato; mutaciones que invalidan solo lo afectado; `clear()` al cerrar sesión.
- `/_next/static/*` inmutable (lo hace Next) y `sw.js` sin caché (si se toca `vercel.json`, confirmado).
- Ningún dato de usuario ni token QR en una caché compartida o en el service worker.

**Resiliencia**
- API dormida comunicada; mapa, asistente y Storage con su fallback; sin conexión manejado.

**Medición**
- LCP, INP y CLS revisados en un celular de gama media en los flujos de la demo; pruebas de falla recorridas.
