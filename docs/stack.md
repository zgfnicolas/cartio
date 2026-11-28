# Librerías y versiones

Qué usa Cartio, en qué versión exacta y por qué. Cómo se elige una versión está en [CONTRIBUTING.md](../CONTRIBUTING.md) › Dependencias.

**Relevado el 2026-11-28** en el registro de npm y los security advisories de GitHub. Las versiones se vuelven a verificar al instalarlas (Fase 1 del plan base), aplicando la política: si salió un parche o un aviso nuevo, manda el dato del día de la instalación, y esta tabla se actualiza en el mismo PR.

Columna **Mín. seguro**: la versión más baja sin avisos conocidos, cuando un aviso obliga a algo más nuevo que lo habitual (excepción por seguridad).

## Runtime y base de datos

| Componente | Versión | Nota |
|---|---|---|
| Node.js | 26.x LTS | `.nvmrc` y `engine-strict` |
| PostgreSQL | 17 | La versión mayor de Supabase (ADR 0002) |
| Imagen local | `postgis/postgis:17-3.7` | Los tags `17-3.5` y `17-3.6` quedaron congelados. Trae Debian trixie; ya no incluye `postgis_tiger_geocoder` ni `address_standardizer`, que no usamos |
| PostGIS | 3.7 local | **Sin verificar en Supabase**: el repo de Supabase lista 3.3.7 sin aclarar la versión de Postgres. Confirmar en el proyecto real con `SELECT extversion FROM pg_extension WHERE extname = 'postgis'` y anotar el desvío acá; las funciones que usamos (`ST_DWithin`, KNN `<->`, `&&`) existen en las dos |
| pgvector | 0.8.x (paquete `postgresql-17-pgvector`) | La 0.9 todavía no salió |

## API (`apps/api`)

| Paquete | Versión | Mín. seguro | Para qué | Descartado / nota |
|---|---|---|---|---|
| express | 5.3.0 | — | Servidor HTTP (ADR 0008) | — |
| pg | 8.23.1 | — | Driver de PostgreSQL | postgres.js |
| drizzle-orm | 0.45.4 | — | ORM (ADR 0003) | 1.0 está en RC: no se adopta |
| drizzle-kit | 0.31.11 | — | Migraciones | Trae `@esbuild-kit/esm-loader` marcado `deprecated`: excepción aceptada por el ADR 0003 |
| zod | 4.6.7 | 4.6.6 | Validación | — |
| @asteasolutions/zod-to-openapi | 9.1.0 | — | OpenAPI 3.1 desde los esquemas Zod (ADR 0011) | zod-openapi 6, que emite OpenAPI 3.2 por defecto |
| pino | 10.4.0 | — | Logs JSON | — |
| pino-http | 11.0.0 | — | Logs por request y `X-Request-Id` | Pocas releases, pero estable |
| helmet | 8.3.0 | — | Headers de seguridad | — |
| express-rate-limit | 8.7.5 | 8.7.5 | Límites de intentos | ≤ 8.7.4 tiene un aviso que desactiva el límite |
| jose | 6.2.15 | — | JWT | Publica parches muy seguido: cualquier 6.2.x reciente sirve |
| argon2 | 0.45.2 | — | Hash de contraseñas (argon2id) | `@node-rs/argon2` 2.2.2, alternativa válida |
| nodemailer | 10.6.1 | 10.4.1 | Correo SMTP | Muchos avisos en 2026: revisar cada semana |
| openai | 7.52.0 | — | SDK contra la API de Groq (ADR 0006) | **Sin verificar** la compatibilidad de la v7 con Groq: probarla en la fase del asistente |
| @huggingface/transformers | 4.3.2 | — | Embeddings `multilingual-e5-small` | Instala binarios nativos (`onnxruntime-node`, `sharp`); el lock tiene que resolver `sharp` ≥ 0.35.5 |
| @supabase/storage-js | 2.119.0 | — | URLs firmadas de Storage | `@supabase/supabase-js` completo, innecesario para solo Storage |
| vitest | 5.1.0 | 5.0.5 | Tests | — |
| supertest | 7.3.2 | — | Tests HTTP | — |
| testcontainers, @testcontainers/postgresql | 12.2.1 | — | PostgreSQL real en los tests | Las dos en la misma versión |
| @types/express, @types/pg, @types/supertest, @types/nodemailer | 5.0.6, 8.23.1, 7.2.1, 8.0.2 | — | Tipos | — |

## Web (`apps/web`)

| Paquete | Versión | Mín. seguro | Para qué | Descartado / nota |
|---|---|---|---|---|
| vite | 8.3.8 | 8.3.7 | Bundler y servidor de desarrollo | ≤ 8.3.6 tiene un aviso crítico (ejecución remota de código) |
| @vitejs/plugin-react | 6.2.1 | — | React en Vite | — |
| @vitejs/plugin-basic-ssl | 2.3.0 | — | HTTPS en desarrollo (cámara y GPS) | — |
| react, react-dom | 19.3.1 | — | UI | Los avisos de 2026 son de los paquetes de RSC, que no usamos |
| react-router | 8.5.1 | 8.5.1 | Rutas | Siete avisos corregidos en 8.5.1 |
| @tanstack/react-query | 5.107.1 | — | Datos del servidor | — |
| react-hook-form | 7.91.0 | — | Formularios | La 8 está en beta |
| @hookform/resolvers | 5.9.2 | — | Resolver de Zod 4 | Las 6 y 7 no aportan nada para Zod |
| tailwindcss, @tailwindcss/vite | 4.3.5 | — | Estilos | — |
| radix-ui | 1.8.1 | — | Primitivas de shadcn/ui | El paquete unificado, el que usa shadcn hoy |
| class-variance-authority | 0.7.1 | — | Variantes de componentes | Sin releases desde 2024, pero shadcn lo sigue usando |
| clsx | 2.1.1 | — | Clases condicionales | Librería terminada |
| tailwind-merge | 3.7.0 | — | Fusión de clases de Tailwind v4 | — |
| lucide-react | 1.70.0 | — | Íconos | — |
| leaflet | 1.9.4 | — | Mapa | La 2.0 está en beta |
| react-leaflet | 5.0.0 | — | Leaflet en React | No soporta Leaflet 2 |
| react-leaflet-cluster | 4.1.3 | — | Agrupar marcadores | Trae `leaflet.markercluster` 1.5.3; la 2.0 es demasiado nueva |
| @fontsource/bricolage-grotesque, @fontsource/inter, @fontsource/space-mono | 5.3.0 | — | Tipografías locales | Variables de Inter y Bricolage disponibles en `@fontsource-variable/*` |
| barcode-detector | 3.2.3 | — | Lector de QR (polyfill de `BarcodeDetector` sobre zxing-wasm) | `html5-qrcode` y `qr-scanner` están abandonados. **Pendiente:** servir el `.wasm` desde el propio sitio (CSP y PWA offline) |
| qrcode.react | 4.2.0 | — | Mostrar el QR (SVG) | `qrcode`, con repo inactivo |
| vite-plugin-pwa | 2.0.0 | — | PWA | Mantenimiento de Workbox 7.4 sin verificar |
| @testing-library/react, @testing-library/dom | 16.3.3, 10.4.2 | — | Tests de componentes | `dom` es peer obligatorio |
| @testing-library/user-event | 14.6.8 | — | Interacciones en tests | — |
| msw | 3.0.4 | — | Mocks de la API en tests | 2.15.0 si se prefiere una línea con más tiempo |
| jsdom | 30.1.3 | — | DOM en Vitest | happy-dom, con avisos graves recientes; jsdom 31 es demasiado nueva |
| @types/react, @types/react-dom, @types/leaflet | 19.3.0, 19.3.0, 1.9.22 | — | Tipos | — |

## Herramientas (raíz)

| Paquete | Versión | Mín. seguro | Para qué | Descartado / nota |
|---|---|---|---|---|
| typescript | 6.0.3 | — | Tipos | La 7 (`latest`) todavía no la soporta typescript-eslint |
| eslint, @eslint/js | 10.14.0, 10.0.1 | — | Lint | — |
| typescript-eslint | 8.72.1 | — | Lint con tipos | Peer `typescript <6.1.0` |
| eslint-plugin-react-hooks | 7.1.1 | — | Reglas de hooks | — |
| eslint-config-prettier | 10.1.8 | — | Apaga reglas que choca con Prettier | — |
| prettier | 3.9.10 | 3.9.10 | Formato | 3.9.0 a 3.9.9 tienen un aviso |
| husky | 9.1.7 | — | Hooks de Git (`pre-commit`, `commit-msg`, `pre-push`) | Sin releases desde 2024, funciona. Alternativa: lefthook |
| lint-staged | 17.6.0 | — | Lint y formato de lo modificado | — |
| @commitlint/cli, @commitlint/config-conventional | 21.2.4 | — | Validar Conventional Commits | Los dos en la misma versión |
| concurrently | 10.0.7 | — | `npm run dev` de API y web | — |
| @types/node | 26.6.6 | — | Tipos de Node 26 | — |
| @playwright/test, @axe-core/playwright | 1.65.0, 4.14.0 | — | E2E y accesibilidad (opcional) | — |

## Descartados

| Paquete | Por qué |
|---|---|
| openapi-typescript, openapi-fetch | Casi sin releases desde febrero de 2026 y sin soporte declarado para TypeScript 6 (ADR 0011) |
| html5-qrcode, qr-scanner | Abandonados |
| happy-dom | Avisos graves recientes; jsdom alcanza |
| Prisma | ADR 0003 |

## Riesgos abiertos

1. **PostGIS en Supabase:** sin verificar (ver arriba).
2. **openai v7 con Groq:** sin verificar; probarlo antes de construir el asistente.
3. **`barcode-detector`:** de dónde se sirve el `.wasm`.
4. **`@huggingface/transformers`:** binarios nativos en `npm ci` y memoria en el plan gratuito de Render.
5. **Paquetes con avisos frecuentes:** `nodemailer`, `vite`, `react-router`; Dependabot semanal y revisar los advisories de GitHub, no solo `npm audit`.
