# apps/web

PWA de Cartio: Next.js (App Router) + React + TypeScript, Tailwind CSS 4 + shadcn/ui, TanStack Query, Leaflet. Estilo y tokens: docs/design.md. Decisión y límites: docs/adr/0013-nextjs-frontend.md.

Se arma en #69 (fase 5 de docs/plans/2026-11-30_project-foundation.md). Hasta entonces, la carpeta solo tiene el esqueleto de #31 (`skeleton/` y `vercel.json`).

**Solo frontend.** No accede a la base, no tiene reglas de negocio y no importa nada de `apps/api`. Los datos salen de la API de Express, con el cliente tipado de `packages/shared` (ADR 0011).

```
app/                 # rutas: las carpetas que forman la URL van en español (verificar-email, comercios/[slug]);
                     # los grupos, en inglés: (public), (customer), (merchant), (admin)
src/
├── features/        # explore, merchant, stamps, reviews, assistant, dashboard, auth
├── components/ui/   # componentes de shadcn/ui
├── lib/             # cliente HTTP tipado, sesión en memoria, lector del SSE del asistente
└── styles/          # globals.css con los tokens (@theme)
public/              # sw.js (service worker propio) y el .wasm del lector de QR, copiado en el build
```

- **Servidor y navegador:** el servidor de Next solo arma el HTML sin datos y los metadatos de la ficha (`generateMetadata`). Todo lo demás, incluidas las pantallas con sesión, el mapa y el lector de QR, son Client Components.
- **Prohibido:** Server Actions, Route Handlers con lógica, el optimizador de `next/image` (`images.unoptimized: true`) y `next/og`.
- **Variables:** solo `NEXT_PUBLIC_*` llega al navegador. `API_ORIGIN` y `PROXY_SECRET` son solo de servidor.
- **`packages/shared`:** la web usa su `dist`. `npm run dev` lo recompila con `tsc -b --watch` al lado de `next dev`.

En desarrollo, la web corre en `http://localhost:5173` y un rewrite de `next.config.ts` reenvía `/api` a `http://localhost:3000`, como hace Vercel en producción. Para probar la cámara y el GPS desde un celular: `npm run dev:https` (`next dev --experimental-https`, con un certificado de mkcert que hay que instalar en el celular). Los certificados quedan en `apps/web/certificates/` y no se suben al repositorio: #69 los suma al `.gitignore`.
