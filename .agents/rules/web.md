---
trigger: glob
globs: "apps/web/src/**/*.ts, apps/web/src/**/*.tsx, apps/web/src/**/*.css, apps/web/app/**/*.ts, apps/web/app/**/*.tsx, apps/web/app/**/*.css"
description: "Convenciones de la web: sistema de diseño neobrutalista, datos del servidor, formularios y accesibilidad."
---

# Reglas para la web

- Idioma (ADR 0009): componentes, hooks, archivos y carpetas en inglés (`stamp-card.tsx` exporta `StampCard`; `use-merchant.ts` exporta `useMerchant`), con los nombres de GLOSSARY.md; textos de la interfaz y comentarios en español rioplatense.
- Estilo según docs/design.md: usá las clases de los tokens (`bg-cream`, `border-ink`, `shadow-md`, `bg-orange`). Nunca colores en hex ni sombras difusas en los componentes.
- Texto sobre `orange` en `ink`, texto sobre `blue` en blanco; `lime` solo para sellos y recompensas.
- Componentes base de shadcn/ui en `src/components/ui/`, adaptados al estilo (borde de 2 px, sombra dura, hover que sube, active que baja).
- Datos del servidor solo con TanStack Query y el cliente tipado de `src/lib/`; nada de `fetch` suelto ni estado global para datos de la API. Excepciones: el prefetch del servidor (abajo) y la subida de la foto a la URL firmada de Storage (`src/lib/images/upload-to-signed-url.ts`), que es otro origen, sin credenciales ni sesión.
- Formularios con React Hook Form y los esquemas Zod de `packages/shared`. Los formularios públicos sin sesión envían con un Server Action y `useActionState` (ADR 0014): `/sumar-comercio` (sin React Hook Form, funciona sin JavaScript) y los de contraseña (`requestPasswordRecovery` y `setPassword` en `src/lib/auth/password-actions.ts`, #310), que validan primero con React Hook Form.
- Cada lista y pantalla tiene estados de carga, vacío y error.
- Accesibilidad: etiqueta visible en cada campo, inputs de 16 px o más, áreas táctiles de 44 px o más, `aria-label` en botones solo con ícono.
- La cámara y la ubicación se piden solo después de explicar para qué; la app funciona si el usuario dice que no.
- Next.js App Router solo como frontend (ADR 0013): nada de la base, de reglas de negocio ni de `apps/api`.
  - Sin Route Handlers con lógica y Server Actions solo en formularios públicos sin sesión (`/sumar-comercio` y los de contraseña, ADR 0014): cada uno valida con Zod de `packages/shared` y decide en el servidor a qué ruta de la API llama; los archivos `'use server'` solo exportan funciones async; sin `next/og` y con `images.unoptimized: true`.
  - El servidor de Next solo pide datos públicos y anónimos con `src/lib/api/server-api.ts` (`generateMetadata` de la ficha y el prefetch de `/`, `/comercios`, `/platos` y `/comercios/[slug]`), con 2 s de tope y respaldo en el navegador (ADR 0014). Ningún archivo `'use client'` lo importa.
  - Pantallas con sesión, mapa, lector de QR, cámara y GPS: Client Components (`'use client'`). El mapa y el lector, con `next/dynamic` y `ssr: false`.
  - La sesión vive solo en el navegador (ADR 0004): `proxy.ts` solo hace un chequeo optimista con la cookie indicadora `__Host-cartio-session` (ADR 0014); `RequireSession` y la API deciden.
  - Las carpetas de `app/` que forman la URL van en español (`verificar-email`, `comercios/[slug]`); los grupos de rutas, en inglés.
- Solo `NEXT_PUBLIC_*` llega al navegador, y es público: ningún secreto con ese prefijo. `API_ORIGIN`, `PROXY_SECRET` y `STORAGE_ORIGIN` son solo de servidor.
- Textos en español rioplatense, de vos, sin emojis.
