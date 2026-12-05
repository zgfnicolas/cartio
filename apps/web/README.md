# apps/web

PWA de Cartio: Next.js (App Router) + React + TypeScript, Tailwind CSS 4 + shadcn/ui, TanStack Query, Leaflet. Estilo y tokens: docs/design.md. Decisión y límites: docs/adr/0013-nextjs-frontend.md.

La base y la PWA las armó #69 (docs/plans/69-web-base-and-pwa.md).

**Solo frontend.** No accede a la base, no tiene reglas de negocio y no importa nada de `apps/api`. Los datos salen de la API de Express, con el cliente tipado de `packages/shared` (ADR 0011).

```
app/                 # rutas: las carpetas que forman la URL van en español (verificar-email, comercios/[slug]);
                     # los grupos, en inglés: (public), (customer), (merchant), (admin). También manifest.ts e icon.svg
proxy.ts             # solo headers: CSP con nonce por pedido; no toca /api ni protege rutas
next.config.ts       # headers fijos, imágenes sin optimizar y rewrite de /api solo en desarrollo
src/
├── features/        # explore, merchant, stamps, reviews, assistant, dashboard, auth
├── components/ui/   # componentes de shadcn/ui
├── lib/             # cn, headers de seguridad; después, cliente HTTP tipado, sesión en memoria y lector del SSE
└── styles/          # globals.css con los tokens (@theme)
public/              # sw.js (service worker propio), offline.html, icons/ y el .wasm del lector de QR (copiado en el build)
test/                # setup de Vitest y el servidor de MSW
```

- **Servidor y navegador:** el servidor de Next solo arma el HTML sin datos y los metadatos de la ficha (`generateMetadata`). Todo lo demás, incluidas las pantallas con sesión, el mapa y el lector de QR, son Client Components.
- **Prohibido:** Server Actions, Route Handlers con lógica, el optimizador de `next/image` (`images.unoptimized: true`) y `next/og`.
- **Variables:** solo `NEXT_PUBLIC_*` llega al navegador. `API_ORIGIN` y `PROXY_SECRET` son solo de servidor.
- **`packages/shared`:** la web usa su `dist`. `npm run dev` lo recompila con `tsc -b --watch` al lado de `next dev`.

En desarrollo, la web corre en `http://localhost:5173` y un rewrite de `next.config.ts` reenvía `/api` a `http://localhost:3000`, como hace Vercel en producción. Para probar la cámara y el GPS desde un celular: `npm run dev:https` (`next dev --experimental-https`, con un certificado de mkcert que hay que instalar en el celular). Los certificados quedan en `apps/web/certificates/` y no se suben al repositorio (`.gitignore`).

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` (raíz) | Compila `packages/shared` y levanta `shared` en modo watch, la API (`:3000`) y la web (`:5173`) |
| `npm run dev:https` (raíz) | Igual, con la web en `https://localhost:5173` |
| `npm run build -w apps/web` | Compila `packages/shared` y después `next build` (lo mismo que corre Vercel) |
| `npm run start -w apps/web` | Sirve el build en `:5173`, sin rewrite de `/api` |
| `npm test -w apps/web` | Vitest con jsdom; MSW hace fallar cualquier pedido sin handler |

## Service worker y headers

- **Service worker** (`public/sw.js`): se registra solo en producción. Guarda `/_next/static/*` al usarlos y precarga `offline.html`; nunca guarda páginas ni intercepta `/api`. Para publicar un cambio de lógica del SW, subí `VERSION` en `sw.js`: la caché vieja se borra al activarse.
- **CSP:** la arma `proxy.ts` con un nonce nuevo por pedido, y Next lo pone en sus scripts. Por eso todas las páginas se renderizan por pedido (`connection()` en el layout raíz). Un script o estilo inline propio necesita el nonce (`(await headers()).get('x-nonce')`). Un origen nuevo (tiles del mapa, bucket de Supabase) se suma en `src/lib/security-headers.ts`, con su test.
