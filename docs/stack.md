# Librerías y versiones

Qué usa Cartio, en qué versión exacta y por qué. Cómo se elige una versión está en [CONTRIBUTING.md](../CONTRIBUTING.md) › Dependencias.

**Relevado el 2026-11-28** en el registro de npm y los security advisories de GitHub. Las versiones se vuelven a verificar al instalarlas (Fase 1 del plan base), aplicando la política: si salió un parche o un aviso nuevo, manda el dato del día de la instalación, y esta tabla se actualiza en el mismo PR.

**Revisado el 2026-12-21 (#347), contra los `package.json`:** las versiones de esta tabla son las instaladas. Revisión anterior, el 2026-12-01 (#113): ninguna versión fijada de una dependencia directa tiene avisos, está `deprecated` ni es beta o RC. La única excepción transitiva es la de drizzle-kit (ver su fila). Los parches que salieron después del relevamiento se revisan el día de la instalación (Fase 1 del plan base).

Columna **Mín. seguro**: la versión más baja sin avisos conocidos, cuando un aviso obliga a algo más nuevo que lo habitual (excepción por seguridad).

## Instalación

`.npmrc` cierra la instalación (#113). npm 11.20, el que trae Node 26, deja abierto por defecto lo que se cierra acá:

| Clave | Qué hace |
|---|---|
| `allow-git=none`, `allow-remote=none` | Rechaza dependencias que apuntan a un repo de Git o a un tarball por URL (error `EALLOWGIT`) |
| `strict-allow-scripts=true` | Un install script que no está en `allowScripts` hace fallar la instalación |
| `min-release-age=3` | No resuelve versiones publicadas hace menos de 3 días |

- **`allowScripts`** (en el `package.json` de la raíz) aprueba cada paquete con install scripts **por versión** (ver `package.json`: hoy incluye `argon2`, `esbuild`, `onnxruntime-node`, `protobufjs`, `ssh2` y `cpu-features`).
- **Un paquete nuevo con install scripts**, o una versión nueva de uno aprobado, se aprueba en el mismo PR: `npm install-scripts approve <paquete>`, después de leer qué ejecuta. Lo mismo vale para los PRs de Dependabot que suban `argon2` o `drizzle-kit`: la instalación falla hasta aprobar la versión nueva.
- **`npm install-scripts approve --dry-run` escribe `package.json` igual** en npm 11.20: revisá con `git diff`.
- **Cooldown:** npm espera 3 días; Dependabot, 30 para npm (90 para una mayor) y 7 para las GitHub Actions. Las actualizaciones de seguridad de Dependabot no esperan, **siempre que estén activas** *Dependabot alerts* y *Dependabot security updates* (ver el riesgo 7). Excepción: las mayores de `typescript` se ignoran (ver su fila). Para un parche de seguridad urgente: `npm install <paquete>@<versión> -w <workspace> --min-release-age=0`, anotado en el PR.

## Runtime y base de datos

| Componente | Versión | Nota |
|---|---|---|
| Node.js | 26.x LTS | `.nvmrc` y `engine-strict`. Confirmado en Vercel y en Render (`26.14.0` vía `NODE_VERSION=26`, #31) |
| PostgreSQL | 17 | La versión mayor de Supabase (ADR 0002) |
| Imagen local | `postgis/postgis:17-3.7` | Los tags `17-3.5` y `17-3.6` quedaron congelados. Trae Debian trixie; ya no incluye `postgis_tiger_geocoder` ni `address_standardizer`, que no usamos |
| PostGIS | 3.7 local · 3.3.7 en Supabase | Confirmado **3.3.7** en el proyecto de producción de Supabase (#31). **Regla:** solo se usan funciones que existen en la 3.3 (`ST_DWithin`, KNN `<->`, `&&`, cast a `geography`) |
| pgvector | 0.8.x (paquete `postgresql-17-pgvector`) | Confirmado **0.8.2** en el proyecto de producción de Supabase (#31) |
| `unaccent` y `pg_trgm` | extensiones de `contrib` de PostgreSQL 17 | Búsqueda del asistente sin tildes y con faltas de ortografía (#275, migración `0005`). Vienen con la imagen local y Supabase las ofrece. **Confirmadas el 2026-12-15** en `cartio-dev` y `cartio-prod`: `pg_trgm` 1.6 y `unaccent` 1.1, y las migraciones `0005` y `0006` aplicadas en los dos |

## API (`apps/api`)

| Paquete | Versión | Mín. seguro | Para qué | Descartado / nota |
|---|---|---|---|---|
| express | 5.3.0 | — | Servidor HTTP (elegido en el armado del proyecto; las capas, en el ADR 0008) | — |
| pg | 8.23.1 | — | Driver de PostgreSQL | postgres.js |
| drizzle-orm | 0.45.4 | — | ORM (ADR 0003) | 1.0 está en RC: no se adopta |
| drizzle-kit | 0.31.11 | — | Migraciones | Trae `@esbuild-kit/esm-loader` y `@esbuild-kit/core-utils`, marcados `deprecated`, y con ellos `esbuild` 0.18.20, que tiene el aviso moderado GHSA-67mh-4wv8-2f99: solo afecta a `esbuild serve`, que drizzle-kit no usa, y no llega a producción (`npm audit --omit=dev` da 0). Excepción aceptada por el ADR 0003. Nunca `npm audit fix --force`: baja drizzle-kit a la 0.18.1. Tampoco un `overrides` de esbuild: rompe el rango `~0.18.20` de `core-utils`. **Condición de salida:** drizzle-kit 1.0 estable, con unos meses publicada |
| zod | 4.6.7 | 4.6.6 | Validación | — |
| @asteasolutions/zod-to-openapi | 9.1.0 | — | OpenAPI 3.1 desde los esquemas Zod (ADR 0011) | zod-openapi 6, que emite OpenAPI 3.2 por defecto |
| pino | 10.4.0 | — | Logs JSON | — |
| pino-http | 11.0.0 | — | Logs por request y `X-Request-Id` | Pocas releases, pero estable |
| helmet | 8.3.0 | — | Headers de seguridad | — |
| express-rate-limit | 8.7.5 | 8.7.5 | Límites de intentos | ≤ 8.7.4 tiene un aviso que desactiva el límite |
| jose | 6.2.18 | - | JWT | Publica parches muy seguido: cualquier 6.2.x reciente sirve |
| argon2 | 0.45.2 | — | Hash de contraseñas (argon2id) | `@node-rs/argon2` 2.2.2, alternativa válida |
| nodemailer | 10.6.2 | 10.4.1 | Correo SMTP **solo en local** (Mailpit) | En prueba y producción los mails salen por la API HTTPS de Mailjet con `fetch`, sin SDK (ADR 0005, nota 2026-11-30). Muchos avisos en 2026: revisar cada semana. **Excepción por seguridad:** toda versión ≥ 10.4.1 tiene menos de un mes; se fija la última de 10.x el día de la instalación (10.6.2 el 2026-12-03, #34; la 10.6.3 tenía menos de 3 días y `.npmrc` no la instala). Se carga con `import()` dinámico solo cuando el transporte es SMTP, así producción nunca la ejecuta |
| ai | 7.1.13 | — | Bucle del asistente en la API: `generateText` con herramientas, `stopWhen`, `tool`, `jsonSchema` y `ai/test` para los tests (ADR 0015). Lo usa el bucle del servidor desde #323 y el eval de cobertura | Es el paquete central: se actualiza junto con los `@ai-sdk/*`. Sin LangChain ni LangGraph. Suma unos 12 MB de RSS: el presupuesto de memoria de Render se mide después del deploy de #323. Están en `dependencies`: Render las instala porque el servidor las usa |
| @ai-sdk/groq | 4.0.98 | — | Proveedor Groq de AI SDK, **en uso desde #323** y cargado dinámicamente desde `assistant-providers.registry.ts` (#324, ADR 0015) | Groq valida los argumentos de las herramientas en su servidor: se manda el esquema relajado |
| @openrouter/ai-sdk-provider | 3.1.0 | — | Proveedor OpenRouter de respaldo cargado dinámicamente por `ASSISTANT_PROVIDER_CHAIN` (#324; los modelos `:free` suelen entrenar con los datos: solo texto anonimizado y sin contexto personal) | — |
| @ai-sdk/cerebras | 3.0.109 | — | Proveedor Cerebras, **bloqueado por `needsCard: true`** (ya no tiene plan gratuito sin tarjeta) | Se puede sacar si nadie lo enciende |
| @ai-sdk/openai-compatible | 3.0.108 | — | Adaptador compatible con OpenAI cargado dinámicamente para Google (Gemini) y Mistral cuando entran en `ASSISTANT_PROVIDER_CHAIN` | — |
| @huggingface/transformers | 4.3.2 | — | Embeddings `multilingual-e5-small` **cuantizado (int8)**, unos 118 MB | Instala binarios nativos (`onnxruntime-node`, `sharp`); el lock tiene que resolver `sharp` ≥ 0.35.5 |
| @supabase/storage-js | 2.119.2 | — | URLs firmadas de Storage | `@supabase/supabase-js` completo, innecesario para solo Storage |
| vitest | 5.1.1 | 5.0.5 | Tests | — |
| vite | 8.4.0 | — | Peer de Vitest en `apps/api` | Vitest lo requiere para resolver su runtime en el monorepo |
| supertest | 7.3.2 | — | Tests HTTP | — |
| testcontainers, @testcontainers/postgresql | 12.2.2 | — | PostgreSQL real en los tests | Las dos en la misma versión |
| @types/express, @types/pg, @types/supertest, @types/nodemailer | 5.0.6, 8.23.1, 7.2.1, 8.0.2 | — | Tipos | — |

**Resuelto sin dependencia** (#113):

| Necesidad | Decisión | Por qué |
|---|---|---|
| Leer la cookie del refresh token (ADR 0004, Fase 4) | Función propia en el módulo `auth`: busca la cookie por nombre en el header `Cookie` y valida el valor con Zod (formato fijo en base64url). Para escribirla alcanza `res.cookie()` de Express. Reglas, cada una con su test:<br>1. **Cookie duplicada:** si el nombre aparece más de una vez, se rechaza; no se elige la primera ni la última (cookie tossing).<br>2. **Tamaño:** un header `Cookie` de más de 4 KB se rechaza antes de recorrerlo.<br>3. **Sin el valor en los logs:** el error no incluye el valor recibido, ni el de Zod.<br>4. **`Path=/api/v1/auth`:** el navegador la manda a las rutas de autenticación.<br>Una cookie rechazada produce un 401. | Express 5 no trae `req.cookies`. El token es opaco y lo generamos nosotros: no hace falta un parser general |
| Contrato en `/api/docs` (ADR 0011, Fase 3) | Devuelve solo el JSON del OpenAPI 3.1. Para verlo: Swagger Editor o la extensión de OpenAPI de VS Code | Un visor de terceros servido desde el mismo origen que la cookie del refresh podría llamar a `/api/v1/auth/refresh`; `SameSite=Strict` no frena a un script del propio sitio. Si algún día se quiere un visor, solo en local |

## Compartido (`packages/shared`)

Compila a `dist/` con `tsc -b tsconfig.build.json` (`composite: true`, `types: []`) y expone la condición de desarrollo `"@cartio/source"` en `exports` (ADR 0012, aceptado en #29).

| Paquete | Versión | Mín. seguro | Para qué | Descartado / nota |
|---|---|---|---|---|
| zod | 4.6.7 | 4.6.6 | Esquemas de requests, responses y listas cerradas | **Una sola versión en todo el monorepo** (`npm ls zod` sin duplicados); la API y la web la usan desde acá |
| @types/node | 26.6.6 | — | Tipos solo para tests (`node:test`, `devDependencies`) | `tsconfig.build.json` fija `types: []` para que el código publicado no dependa de Node ni del DOM |

## Web (`apps/web`)

Next.js (App Router) como frontend puro (ADR 0013). **Relevado el 2026-12-04 (#141)** en el registro de npm y en los security advisories de GitHub de `vercel/next.js` y `facebook/react`.

| Paquete | Versión | Mín. seguro | Para qué | Descartado / nota |
|---|---|---|---|---|
| next | 16.4.6 | 16.4.5 | Framework: rutas por carpetas de `app/`, build con Turbopack, servidor en Vercel | **Excepción por seguridad:** toda versión sin avisos tiene menos de un mes (16.4.5 es del 2026-11-03). Avisos casi todos los meses desde diciembre de 2025, incluidas ejecuciones remotas de código en RSC, en el optimizador de imágenes y en `next/og`: Server Actions solo en formularios públicos sin sesión (`/sumar-comercio` y los de contraseña, ADR 0014), `images.unoptimized: true` y sin `next/og` (ADR 0013) |
| react, react-dom | 19.3.1 | 19.3.1 | UI | Con App Router sí se usan React Server Components: la 19.3.1 corrige la ejecución remota de código de octubre de 2026 |
| @tanstack/react-query | 5.108.2 | — | Datos del servidor, pedidos desde el navegador | — |
| react-hook-form | 7.92.0 | — | Formularios | La 8 está en beta. Instalada el 2026-12-07 (#163): publicada el 2026-10-23, sin avisos y con peer de React 19 |
| @hookform/resolvers | 5.9.2 | — | Resolver de Zod 4 | Las 6 y 7 no aportan nada para Zod. Instalada el 2026-12-07 (#163): publicada el 2026-10-17, sin avisos y con peer de Zod `^3.25.0 \|\| ^4.0.0` |
| tailwindcss, @tailwindcss/postcss | 4.3.5 | — | Estilos; Next procesa el CSS con PostCSS | Los dos en la misma versión. `@tailwindcss/postcss` trae `postcss`; se agrega aparte solo si #69 muestra que hace falta |
| radix-ui | 1.8.1 | — | Primitivas de shadcn/ui | El paquete unificado, el que usa shadcn hoy |
| get-nonce | 1.0.1 | — | Pasa el nonce de la CSP al `<style>` que inserta el diálogo de Radix al trabar el scroll (#70) | Es el paquete que lee `react-style-singleton`, dependencia de Radix: la misma versión, una sola copia. Librería terminada: sin dependencias, sin avisos y sin releases desde 2020. Descartado: `style-src 'unsafe-inline'` en producción (en desarrollo sí va, sin nonce, por #185) |
| class-variance-authority | 0.7.1 | — | Variantes de componentes | Sin releases desde 2024, pero shadcn lo sigue usando |
| clsx | 2.1.1 | — | Clases condicionales | Librería terminada |
| tailwind-merge | 3.7.1 | — | Fusión de clases de Tailwind v4 | — |
| lucide-react | 1.77.0 | — | Íconos | Instalada el 2026-12-05 (#70) con 29 días; cumple el mes desde el 2026-12-06 |
| gsap | 3.15.1 | — | Animaciones editoriales, paralaje y `ScrollTrigger` en portada y ficha (`prefers-reduced-motion` respetado vía `gsap.matchMedia()`) | Instalada el 2026-12-27 para el rediseño UI/UX; sin install scripts. **Licencia:** Standard "no charge" license de GreenSock (permite uso gratuito comercial y educativo salvo productos competidores de herramientas de animación; no es MIT). Revisada en `security-reviewer`: sin plugins externos ni `innerHTML` |
| leaflet | 1.9.4 | — | Mapa | Librería terminada: la línea 1.x es la final y la 2.0 sigue en beta. Instalada el 2026-12-13 (#97), sin avisos. Solo en el navegador: `next/dynamic` con `ssr: false` |
| react-leaflet | 5.0.0 | — | Leaflet en React | Librería terminada: peers `react ^19` y `leaflet ^1.9`. No soporta Leaflet 2. **Licencia Hippocratic-2.1**, no MIT: permite el uso con condiciones éticas, sin conflicto para el proyecto (#141). Instalada el 2026-12-13 (#97), sin avisos |
| react-leaflet-cluster | 4.1.3 | — | Agrupar marcadores | Trae `leaflet.markercluster` 1.5.3; la 2.0 es demasiado nueva. MIT (en npm figura "see license"). Instalada el 2026-12-13 (#97), sin avisos |
| barcode-detector | 3.2.4 | — | Lector de QR (polyfill de `BarcodeDetector` sobre zxing-wasm) | `html5-qrcode` y `qr-scanner` están abandonados. Instalada el 2026-12-11 (#80), sin avisos. El `.wasm` se copia a `public/` en el build y se sirve desde el propio sitio (ADR 0013) |
| qrcode.react | 4.2.0 | — | Mostrar el QR (SVG) | Librería terminada: sin dependencias y con peer `react ^19`. Instalada el 2026-12-11 (#79), sin avisos. Descartado: `qrcode`, con repo inactivo |
| write-excel-file | 4.1.23 | — | Exportar informes `.xlsx` multi-hoja en el navegador | Sin install scripts; se importa de forma diferida (`write-excel-file/browser`) solo al descargar Excel, sin sumar memoria en Render |
| @testing-library/react, @testing-library/dom | 16.3.3, 10.4.2 | — | Tests de componentes | `dom` es peer obligatorio |
| @testing-library/user-event | 14.6.13 | — | Interacciones en tests | — |
| axe-core | 4.14.1 | — | Accesibilidad en los tests de componentes (RNF-05, #70) | Cuando se instale `@axe-core/playwright` (pendiente), tiene que traer esta misma versión: una sola en el monorepo. Descartado: `vitest-axe`, sin releases desde enero de 2025 y en `0.1.0` |
| msw | 3.0.7 | — | Mocks de la API en tests | 2.15.0 si se prefiere una línea con más tiempo |
| jsdom | 30.1.3 | — | DOM en Vitest | happy-dom, con avisos graves recientes; jsdom 31 es demasiado nueva |
| vitest | 5.1.1 | 5.0.5 | Tests de Client Components, hooks, el cliente HTTP, el parser del SSE y `generateMetadata` | La misma versión que la API: una sola en el monorepo |
| vite | 8.4.0 | 8.3.7 | Peer de Vitest, solo para los tests | Ya no es el bundler. La misma versión que la API |
| @vitejs/plugin-react | 6.3.0 | — | JSX en Vitest | Peer `vite ^8` |
| @types/react, @types/react-dom, @types/leaflet | 19.3.0, 19.3.0, 1.9.22 | — | Tipos | `@types/leaflet` instalada el 2026-12-13 (#97), sin avisos |

Fuentes: `next/font/google` (parte de `next`), sin paquetes de Fontsource (`docs/design.md`).

## Herramientas (raíz)

| Paquete | Versión | Mín. seguro | Para qué | Descartado / nota |
|---|---|---|---|---|
| typescript | 6.0.3 | — | Tipos | La 7 (`latest`) todavía no la soporta typescript-eslint: la versión fijada (8.72.1) y la última publicada (8.74.0) exigen `typescript <6.1.0`. `.github/dependabot.yml` ignora las mayores de `typescript` para que no la proponga cada semana (#117). **Condición de salida:** typescript-eslint con soporte para TypeScript 7; ese día se saca la regla |
| eslint, @eslint/js | 10.16.0, 10.0.1 | — | Lint | — |
| typescript-eslint | 8.74.0 | — | Lint con tipos | Peer `typescript <6.1.0` |
| eslint-plugin-react-hooks | 7.1.1 | — | Reglas de hooks | — |
| @next/eslint-plugin-next | 16.4.6 | — | Reglas de Next para `apps/web` (ADR 0013) | Siempre en la misma versión que `next`. Descartado: `eslint-config-next`, que trae su propia configuración y choca con la de la raíz |
| eslint-config-prettier | 10.1.8 | — | Apaga reglas que choca con Prettier | — |
| prettier | 3.10.1 | 3.9.10 | Formato | 3.9.0 a 3.9.9 tienen un aviso. No formatea `*.md`: alinea las tablas con espacios y agranda los documentos (ver `.prettierignore`, #28) |
| husky | 9.1.7 | — | Hooks de Git (`pre-commit`, `commit-msg`, `pre-push`) | Sin releases desde 2024, funciona. Alternativa: lefthook |
| lint-staged | 17.6.1 | — | Lint y formato de lo modificado | — |
| @commitlint/cli, @commitlint/config-conventional | 21.2.4 | — | Validar Conventional Commits | Los dos en la misma versión |
| concurrently | 10.0.7 | — | `npm run dev` de API y web | Se instaló la 10.0.6 por tener la 10.0.7 solo 25 días (#28); Dependabot la actualizó a la 10.0.7 |
| @types/node | 26.6.6 | — | Tipos de Node 26 | — |
| @playwright/test | 1.65.1 | — | Tests en un navegador real: hoy, que las pantallas públicas no se desborden a lo ancho (RNF-05, #444) | `npm run test:e2e -w apps/web`: compila la web, la levanta en el puerto 5174 y simula la API, sin Docker. Usa el Chrome instalado (`channel: 'chrome'`), sin descargar navegadores. Es la última versión con más de un mes; todavía no corre en CI (#105) ni cubre el guion de la demo (#107) |
| @axe-core/playwright | 4.14.1 | — | Accesibilidad sobre el navegador (RNF-05) | Pendiente (#447). La accesibilidad hoy se prueba con axe-core en Vitest |

## Servicios externos (planes gratuitos, relevado el 2026-11-30)

| Servicio | Para qué | Límite que importa |
|---|---|---|
| Render | API (prueba y producción) | 512 MB y 0,1 CPU; 750 h por mes compartidas; duerme a los 15 min; **SMTP bloqueado**; sin *pre-deploy command* |
| Vercel (Hobby) | Web | Rewrite externo con 120 s de timeout y caché según `Cache-Control`; vistas previas sin login: Hobby no permite miembros y la Deployment Protection está desactivada (#205) |
| Supabase | Base y Storage | 2 proyectos activos; 500 MB de base; 1 GB de Storage; pausa tras una semana sin actividad |
| Groq | LLM | `gpt-oss-120b`: unos 30 pedidos por minuto, ~100 por día medidos en ADR 0015 (`1.000` nominal) y 8.000 tokens por minuto |
| Mailjet | Mails de cuenta | 200 por día; remitente validado sin dominio propio; riesgo de spam |

## Descartados

| Paquete | Por qué |
|---|---|
| openapi-typescript, openapi-fetch | Casi sin releases desde febrero de 2026 y sin soporte declarado para TypeScript 6 (ADR 0011) |
| html5-qrcode, qr-scanner | Abandonados |
| happy-dom | Avisos graves recientes; jsdom alcanza |
| Prisma | ADR 0003 |
| Gmail SMTP en producción | Render gratuito bloquea SMTP (ADR 0005, nota 2026-11-30) |
| Resend | Exige un dominio propio para enviar a cualquier destinatario |
| cookie-parser | Sin releases desde 2024 (1.4.7) y trae `cookie` 0.7 y la firma de cookies, que no usamos. La cookie del refresh se lee con una función propia (#113) |
| swagger-ui-express | Sin releases desde 2024 (5.0.1). `swagger-ui-dist` trae `@scarf/scarf`, cuyo `postinstall` manda telemetría. Además sirve scripts de terceros en el origen de la API (#113) |
| @scalar/express-api-reference | Versión 0.x que publica todos los días: nunca cumple el mes de la política (#113) |
| vite-plugin-pwa, Serwist (`@serwist/turbopack`, `@serwist/next`) | Service worker propio con `app/manifest.ts` (ADR 0013). Serwist sumaba tres dependencias, con menos de un mes, y `esbuild` con install scripts |
| react-router | Las rutas son las carpetas de `app/` de Next (ADR 0013) |
| @vitejs/plugin-basic-ssl | `next dev --experimental-https` (`npm run dev:https`) |
| @tailwindcss/vite | Next usa PostCSS: `@tailwindcss/postcss` |
| @fontsource-variable/bricolage-grotesque, @fontsource-variable/inter, @fontsource/space-mono | `next/font/google`, servidas desde el propio sitio |
| @ai-sdk/react y el protocolo "UI Message Stream" (Vercel AI SDK **en la web**; `ai` sí se usa en la API, ADR 0015) | Obligan a la API a hablar el protocolo "UI Message Stream" y están pensados para chats con historial, y el contexto corto de RN-31 (#278) es de 3 vueltas en memoria que arma la propia web. Lector propio del SSE (ADR 0013) |
| eslint-config-next | Ver `@next/eslint-plugin-next` |
| Jest (`next/jest`) | Vitest ya está en la API |
| @vercel/config | Descartado en #31: `apps/web/vercel.json` ya resuelve `$API_ORIGIN` y `$PROXY_SECRET` por entorno con `routes` y `transforms`, sin `vercel.ts` |

## Riesgos abiertos

1. ~~**PostGIS en Supabase:**~~ **Cerrado (#31):** confirmados PostGIS `3.3.7` y pgvector `0.8.2` en `cartio-prod`.
2. ~~**openai v7 con Groq:**~~ **Reemplazado (ADR 0015, #321):** el bucle pasa a AI SDK 7 con una cadena de proveedores gratuitos. Memoria medida en local: pico máximo de 469 MB con AI SDK en la prueba de #321, pegado al umbral de 470 MB, y 374 MB con el bucle real en #323 (Windows); se mide el servidor real después del deploy de #323. El SDK `openai` se dio de baja en #323.
3. ~~**`barcode-detector`:**~~ **Decidido (#141):** el `.wasm` se copia a `public/` en el build de la web.
4. ~~**`@huggingface/transformers`:**~~ **Mitigado (#31):** en Render Free (512 MB), con `ONNXRUNTIME_NODE_INSTALL=skip`, `Xenova/multilingual-e5-small` (`q8`) carga en 37,9 s y estabiliza en **422,6 MB RSS** (pico **436,2 MB**), dejando ~75–90 MB de margen. Cargar el modelo (desde #266, al arrancar y en segundo plano) en una sola instancia y vigilar el RSS al sumar el resto de los módulos.
5. **Paquetes con avisos frecuentes:** `nodemailer`, `next` y `react` (casi todos los meses desde diciembre de 2025); Dependabot semanal y revisar los advisories de GitHub, no solo `npm audit`.
6. ~~**Node 26 en Render:**~~ **Cerrado (#31):** confirmado Node `26.14.0` vía `NODE_VERSION=26`.
7. **Alertas de Dependabot apagadas:** al 2026-12-01, el repo no tiene activadas *Dependabot alerts* ni *Dependabot security updates*. Con el cooldown de 30 días, un parche de seguridad solo llega rápido si están activas (#113).
8. **Proxy con el preset de Next.js:** `apps/web/vercel.json` (`routes` + `transforms`) y el SSE se probaron en #31 con el preset `Other`. Con el preset de Next, el rewrite se verificó el 2026-12-12 en #205 (absorbió #146); el SSE falta probarlo en #101.
9. **HTTPS en desarrollo:** `next dev --experimental-https` es experimental. Alternativa: probar en una vista previa.
