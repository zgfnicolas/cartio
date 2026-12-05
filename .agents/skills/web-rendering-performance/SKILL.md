---
name: web-rendering-performance
description: Rendering y performance de la PWA de Cartio (Next.js App Router en Vercel como frontend puro, API en Render) — code splitting por ruta y lazy de lo pesado (Leaflet, lector de QR, panel del comercio), caché de TanStack Query (staleTime, invalidación, prefetch), headers de caché en vercel.json (assets inmutables, sw.js sin caché), service worker y PWA, la API dormida de Render, imágenes y fuentes sin CLS, Core Web Vitals (LCP, INP, CLS) en celulares de gama media, presupuestos de JS, hidratación de estado sin parpadeos y medición en campo. Usala siempre que algo cargue lento, una pantalla tarde en responder, se agregue una dependencia pesada al front, se toque vercel.json, el service worker o la caché de queries, o se revise el rendimiento de la web, aunque el pedido solo diga "tarda", "se traba", "pesa mucho" o "funciona offline".
---

# Rendering y performance de la web

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `.agents/rules/web.md`, `docs/sad.md` o `docs/adr/`, mandan esos.

**Prioridades:** UX → correctitud → seguridad → performance → resiliencia → costo (cero) → simplicidad.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Rendering | Next.js App Router (ADR 0013). El servidor arma el HTML sin datos; los datos se piden desde el navegador con TanStack Query. La única excepción es `generateMetadata` de la ficha (2 s de tope, respaldo genérico). Pedir datos en el servidor sería un ADR nuevo |
| Entrega | Vercel sirve los estáticos desde su CDN y reescribe `/api/*` hacia Render (ADR 0005) |
| API | Render gratuito: se duerme tras 15 min sin tráfico y tarda hasta un minuto en volver |
| Datos | TanStack Query: la caché del cliente es la capa principal |
| Pesados | Leaflet + markercluster (mapa), lector de QR con la cámara, panel del comercio, chat del asistente |
| Usuario de referencia | Celular Android de gama media en 4G, parado en la caja |

## 1. Reglas duras
- Code splitting por ruta lo hace Next solo. Lo pesado que no se ve al entrar (mapa, lector de QR, chat) va con `next/dynamic` y, si usa el navegador, `ssr: false`.
- Ninguna dependencia pesada en el chunk de entrada sin medir su peso (el bundle analyzer es una dependencia nueva: proponelo).
- Assets con hash: caché inmutable de un año. El HTML de las pantallas y `sw.js`: sin caché larga, para que un deploy llegue enseguida.
- Datos de un usuario nunca en una caché compartida: las respuestas de la API con datos propios llevan `Cache-Control: no-store` (regla api.md), y el service worker no las guarda.
- Fetches independientes en paralelo; ningún dato lento bloquea el resto de la pantalla.
- Imágenes y logos con dimensiones o `aspect-ratio`; la imagen principal no es lazy.
- Core Web Vitals evaluados en un celular real o con throttling de gama media; Lighthouse solo para detectar regresiones.
- Sin servicios pagos de monitoreo (proyecto de curso).

## 2. Referencias
| Archivo | Cuándo |
|---|---|
| [references/loading-and-bundle.md](references/loading-and-bundle.md) | Splitting por ruta, lazy, prefetch por intención, imágenes, fuentes, presupuestos, INP y trabajo pesado |
| [references/cache-and-pwa.md](references/cache-and-pwa.md) | TanStack Query, `vercel.json`, service worker y PWA, API dormida, offline, fallbacks |
| [references/measurement.md](references/measurement.md) | Core Web Vitals en campo y laboratorio, pruebas de falla, antipatrones, Definition of Done |

Skills relacionadas: `react-interface-engineering`, `ux-laws-react`, `semantic-html-seo-a11y` (la decisión pendiente de indexación), `node-backend-engineering` (lado servidor), `modern-web-guidance`.
