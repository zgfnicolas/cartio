# apps/web

PWA de Cartio: React + Vite + TypeScript, Tailwind CSS 4 + shadcn/ui, TanStack Query, React Router, Leaflet. Estilo y tokens: docs/design.md.

Se arma en la fase 5 de docs/plans/2026-11-30_project-foundation.md.

```
src/
├── app/             # router, providers, layouts
├── features/        # explore, merchant, stamps, reviews, assistant, dashboard, auth
├── components/ui/   # componentes de shadcn/ui
├── lib/             # cliente HTTP tipado con los esquemas de packages/shared (ADR 0011), sesión en memoria
└── styles/          # globals.css con los tokens (@theme)
```

En desarrollo, Vite reenvía `/api` a `http://localhost:3000`, igual que Vercel en producción. Para probar la cámara y el GPS desde un celular, el servidor de desarrollo corre con HTTPS (`@vitejs/plugin-basic-ssl`).
