---
trigger: glob
globs: "apps/web/src/**/*.ts, apps/web/src/**/*.tsx, apps/web/src/**/*.css"
description: "Convenciones de la web: sistema de diseño neobrutalista, datos del servidor, formularios y accesibilidad."
---

# Reglas para la web

- Idioma (ADR 0009): componentes, hooks, archivos y carpetas en inglés (`stamp-card.tsx` exporta `StampCard`; `use-merchant.ts` exporta `useMerchant`), con los nombres de GLOSSARY.md; textos de la interfaz y comentarios en español rioplatense.
- Estilo según docs/design.md: usá las clases de los tokens (`bg-cream`, `border-ink`, `shadow-md`, `bg-orange`). Nunca colores en hex ni sombras difusas en los componentes.
- Texto sobre `orange` en `ink`, texto sobre `blue` en blanco; `lime` solo para sellos y recompensas.
- Componentes base de shadcn/ui en `src/components/ui/`, adaptados al estilo (borde de 2 px, sombra dura, hover que sube, active que baja).
- Datos del servidor solo con TanStack Query y el cliente tipado de `src/lib/`; nada de `fetch` suelto ni estado global para datos de la API.
- Formularios con React Hook Form y los esquemas Zod de `packages/shared`.
- Cada lista y pantalla tiene estados de carga, vacío y error.
- Accesibilidad: etiqueta visible en cada campo, inputs de 16 px o más, áreas táctiles de 44 px o más, `aria-label` en botones solo con ícono.
- La cámara y la ubicación se piden solo después de explicar para qué; la app funciona si el usuario dice que no.
- Solo variables `VITE_*`; ningún secreto en el front.
- Textos en español rioplatense, de vos, sin emojis.
