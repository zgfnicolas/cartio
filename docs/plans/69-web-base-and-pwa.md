# Plan: web base y PWA

Fecha: 2026-12-05 · Issue: #69 (spec #21, ticket 8.1) · Rama: `feat/69-web-base-y-pwa` · Estado: Hecho; la verificación en una vista previa pasa a #146

## Contexto
`apps/web` solo tiene el esqueleto de #31 (`skeleton/index.html`, `vercel.json` con preset `Other`, un `package.json` vacío y un `tsconfig.json` con `customConditions`). El ADR 0013 (#141, ya en `develop`) pasó la web a Next.js App Router como frontend puro. Este ticket arma la base sobre la que se construyen los siguientes: #70 (componentes), #71 (cliente HTTP), #72–#74 (pantallas de cuenta). El blocker #28 está cerrado.

Queda **fuera** (son otros tickets): componentes de shadcn (#70), cliente HTTP y aviso de RNF-10 (#71), pantallas (#72+), `generateMetadata` de la ficha (#76), mapa y QR.

## Decisiones (aprobadas al pedir el plan)
1. **CSP con nonce en `proxy.ts`, solo para headers.** Next 16 arma la CSP con nonce únicamente en `proxy.ts`. Su `matcher` excluye `/api`, `/_next/static`, `/_next/image`, `sw.js`, `offline.html`, `manifest.webmanifest` e íconos, así `/api` sigue resuelto por `vercel.json` en la CDN. Costo: las páginas se renderizan por pedido (sin HTML estático). Se aclara en el ADR 0013 (sin ADR nuevo): lo descartado sigue siendo `proxy.ts` *para reenviar `/api`*.
2. **Íconos provisorios** (192, 512 y maskable) armados desde el logo con los tokens; queda anotado en `docs/design.md` › Pendiente para reemplazarlos.

Decisiones propias del plan (se pueden objetar al revisar):
3. **Página "Sin conexión" estática** en `public/offline.html`: HTML sin JavaScript, con estilos propios y fuentes del sistema. Así no depende del nonce ni de chunks de `/_next/static`. Su CSP (sin scripts) sale de `headers()` de `next.config.ts`.
4. **Headers fijos** (`nosniff`, `Referrer-Policy`, `Permissions-Policy`) en `headers()` de `next.config.ts` para todo menos `/api/*`; la CSP (con `frame-ancestors 'none'`) la pone `proxy.ts`. Las respuestas de `/api` conservan los headers de la API.
5. **Build de `shared` dentro del build de la web**: `"build": "tsc -b ../../packages/shared/tsconfig.build.json && next build"`. Vercel corre `npm run build`, así que no hace falta `buildCommand`. `tsc -b` es incremental: en `npm run build` de la raíz no recompila dos veces.
6. **Sin `npx shadcn init`**: `components.json` y `src/lib/utils.ts` (`cn`) a mano, para no sumar dependencias fuera de la lista. Los componentes los agrega #70.

## Fases (cada una termina con lint, typecheck y tests en verde, y se detiene para revisión)

### Fase 1 — Next.js, scripts, TypeScript, lint y tests
- **Dependencias (con permiso, versiones exactas de `docs/stack.md` › Web):**
  - `-w apps/web`: `next@16.4.6`, `react@19.3.1`, `react-dom@19.3.1`, `@tanstack/react-query@5.107.1`, `@cartio/shared@0.0.0`, `tailwindcss@4.3.5`, `@tailwindcss/postcss@4.3.5`, `class-variance-authority@0.7.1`, `clsx@2.1.1`, `tailwind-merge@3.7.0`.
  - dev `-w apps/web`: `@types/react@19.3.0`, `@types/react-dom@19.3.0`, `vitest@5.1.0`, `vite@8.4.0`, `@vitejs/plugin-react@6.2.1`, `jsdom@30.1.3`, `@testing-library/react@16.3.3`, `@testing-library/dom@10.4.2`, `@testing-library/user-event@14.6.8`, `msw@3.0.4`.
  - dev raíz: `@next/eslint-plugin-next@16.4.6`, `eslint-plugin-react-hooks@7.1.1`.
  - `allowScripts` de la raíz: decidir por paquete lo que pida `strict-allow-scripts` (probables: `msw` → `false`, `sharp` → `false` porque `images.unoptimized`). Si aparece otro, freno y pregunto.
- `apps/web/package.json`: `dev` (`next dev -p 5173`), `dev:https` (`next dev -p 5173 --experimental-https`), `build` (decisión 5), `start` (`next start -p 5173`), `typecheck` (`tsc --noEmit`), `lint`, `test` (`vitest run`).
- `packages/shared/package.json`: `dev` = `tsc -b tsconfig.build.json --watch`.
- Raíz `package.json`: `dev` y `dev:https` compilan `shared` una vez y después corren con `concurrently` tres procesos (`shared`, `api`, `web`).
- `apps/web/tsconfig.json`: extiende `tsconfig.base.json`; suma `lib: ["dom", "dom.iterable", "es2024"]`, `module: "esnext"`, `moduleResolution: "bundler"`, `jsx`, `plugins: [{ name: "next" }]`, `paths` `@/*` → `./src/*`; **sin `customConditions` ni `allowImportingTsExtensions`**. Se aceptan los cambios que Next escribe en el primer `next dev`, revisándolos contra el base estricto (`exactOptionalPropertyTypes`, `verbatimModuleSyntax`). Actualizar el comentario de `tsconfig.base.json` que nombra a Vite.
- `apps/web/next.config.ts`: `images.unoptimized: true`, `poweredByHeader: false`, `reactStrictMode: true`, `rewrites()` de `/api/:path*` → `http://localhost:3000/api/:path*` **solo si `NODE_ENV === 'development'`**. Sin Server Actions, Route Handlers ni `next/og`.
- `app/layout.tsx` (`lang="es-AR"`), `app/page.tsx` provisoria y `app/providers.tsx` (`'use client'`, `QueryClientProvider`).
- `.gitignore`: `.next/`, `next-env.d.ts`, `apps/web/certificates/`. `.prettierignore` y `globalIgnores` de ESLint: `.next/`.
- `eslint.config.mjs`: bloque para `apps/web/**/*.{ts,tsx}` con `@next/next` (`recommended` + `core-web-vitals`, `settings.next.rootDir: 'apps/web'`) y `react-hooks` recommended.
- `apps/web/vitest.config.ts`: `@vitejs/plugin-react`, `environment: 'jsdom'`, `setupFiles` con el servidor de MSW (`msw/node`: `listen({ onUnhandledRequest: 'error' })`, `resetHandlers`, `close`) y `cleanup` de Testing Library; alias `@`.
- Test inicial: la página de inicio renderiza con Testing Library (prueba que jsdom, React y MSW quedan configurados).

**Hecho en la Fase 1 (2026-12-05):**
- Dependencias instaladas con las versiones de la lista; ningún paquete pidió `allowScripts`. `npm audit` marca 11 moderadas que ya estaban, todas de `drizzle-kit` y `testcontainers` (desarrollo de la API).
- Desvíos del plan:
  - MSW 3 renombró `onUnhandledRequest` a `onUnhandledFrame`;
  - `.prettierignore` no cambia: Prettier ya respeta `.gitignore`, que suma `.next/` y `next-env.d.ts`;
  - `app/` queda en la raíz de `apps/web` (como dice su README), así que en la Fase 3 `proxy.ts` va en `apps/web/proxy.ts`, al lado de `app/`, y no en `src/`;
  - `next build` no reescribió `tsconfig.json`.
- `npm run build`, `npm test`, `npm run lint` y `npm run typecheck` en verde desde la raíz. Falta probar a mano `npm run dev` con la API y la base levantadas (rewrite de `/api`).

### Fase 2 — Sistema de diseño base
- `src/styles/globals.css` con el bloque de `docs/design.md` › Implementación (`@import "tailwindcss"`, `@theme inline` de fuentes, `@theme` de tokens y variables de shadcn). `postcss.config.mjs` con `@tailwindcss/postcss`.
- Fuentes en `app/layout.tsx` con `next/font/google`: Bricolage Grotesque (`--font-bricolage`), Inter (`--font-inter`), Space Mono (`--font-space-mono`), con pesos de `docs/design.md` › Tipografía y `display: 'swap'`.
- `components.json` de shadcn (estilo, alias `@/components`, `@/lib/utils`, CSS en `src/styles/globals.css`, `iconLibrary: lucide`) y `src/lib/utils.ts` con `cn` (`clsx` + `tailwind-merge`). Test de `cn`.
- `app/page.tsx` provisoria con los tokens (fondo crema, título en display) para validar a ojo en `npm run dev`.

**Hecho en la Fase 2 (2026-12-05):**
- `src/styles/globals.css` copia el bloque de `docs/design.md` sin cambios y suma una capa `base` con el fondo, la tinta, `font-sans` en el `body` y el anillo de foco de 2 px en `blue` separado 2 px.
- Fuentes con `next/font/google`: el build las descarga a `.next/static/media` y las sirve desde el propio sitio.
- `components.json` con estilo `new-york`, `rsc: true`, alias `@/components/ui` y `iconLibrary: lucide`. `lucide-react` y `radix-ui` se instalan en #70, junto con el primer componente.
- La página provisoria usa los tokens: logotipo "cartio" en minúscula (`docs/design.md` › Logo) y una tarjeta `paper` con borde y sombra dura. El test de inicio se ajustó al logotipo.
- Tests de `cn`, incluido que `tailwind-merge` trate `bg-cream` y `bg-orange` como el mismo grupo.
- `npm run build -w apps/web`, `npm test`, `npm run lint` y `npm run typecheck` en verde.

### Fase 3 — PWA y headers de seguridad
- `app/manifest.ts`: `name`, `short_name`, `lang: 'es-AR'`, `start_url: '/'`, `scope: '/'`, `display: 'standalone'`, `background_color`/`theme_color` de los tokens, íconos 192/512/maskable en `public/icons/`. `viewport.themeColor` en el layout.
- Íconos provisorios (decisión 2): SVG fuente en `public/icons/` y PNG exportados. Nota en `docs/design.md` › Pendiente.
- `public/sw.js` propio (alcance `/`):
  - `install`: precarga solo `/offline.html`; `activate`: borra cachés de versiones viejas (`cartio-v<N>`).
  - `fetch`: ignora todo lo que no sea `GET` del mismo origen; **nunca intercepta `/api/*`**; `/_next/static/*` → caché primero y guarda al usar; navegaciones → red y, si falla, `/offline.html`. Nada más se guarda (lista cerrada del ADR 0013).
- `src/components/service-worker-registration.tsx` (`'use client'`): registra `/sw.js` solo en producción (en desarrollo lo desregistra, para no pelear con HMR).
- `public/offline.html` (decisión 3): "Sin conexión", texto en voseo, botón "Reintentar" como enlace a `/`.
- `apps/web/proxy.ts` (decisión 1): nonce por pedido (`crypto.randomUUID` en base64), CSP
  `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'nonce-…'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`
  (en desarrollo suma `'unsafe-eval'` y deja `upgrade-insecure-requests` afuera). Pasa el nonce en el header `x-nonce` del pedido. Las fuentes extra (tiles del mapa, bucket de Supabase) las suman sus tickets.
- `next.config.ts` › `headers()`: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=(), payment=(), usb=()` en `/((?!api/).*)`; `Cache-Control: no-cache` y `Service-Worker-Allowed: /` en `/sw.js`; CSP sin scripts para `/offline.html`.
- **Tests (la "prueba" del criterio):**
  - `proxy.test.ts` (entorno node): con un `NextRequest` a `/`, la respuesta trae la CSP con un nonce distinto en cada pedido, `frame-ancestors 'none'`, y el `x-nonce` coincide; el `config.matcher` no alcanza `/api/health/ready`, `/_next/static/x.js` ni `/sw.js`.
  - `next.config.test.ts`: `headers()` devuelve los tres headers fijos y no tiene regla para `/api/*`; `rewrites()` devuelve `[]` fuera de desarrollo.
  - `manifest.test.ts`: tiene íconos 192, 512 y uno `maskable`, `display: standalone` y `scope: '/'`.
- Verificación local: `npm run build -w apps/web && npm run start -w apps/web`, Chrome DevTools › Application (manifest instalable, SW activo, caché solo con `/_next/static` y `offline.html`), modo sin conexión, y `curl -I` para ver los headers.

**Hecho en la Fase 3 (2026-12-05):**
- Íconos provisorios a partir de `docs/assets/cartio-icono-propuesta.svg`; la versión maskable tiene fondo naranja hasta el borde y el pin al 75 %, dentro de la zona segura. Favicon en `app/icon.svg`. Nota en `docs/design.md` › Pendiente.
- La CSP y los headers fijos viven en `src/lib/security-headers.ts`, que usan `proxy.ts` y `next.config.ts`. El layout raíz llama a `connection()`: todas las páginas se renderizan por pedido, para que Next ponga el nonce en sus scripts.
- La matriz de `proxy.ts` se prueba con `unstable_doesMiddlewareMatch` de `next/experimental/testing/server`.
- ESLint: bloque para `public/sw.js` con los globales del worker.
- Verificado con `next build` y `next start` (puerto 5174, porque el 5173 estaba ocupado por `npm run dev`):
  - `/`: CSP con nonce y sin `unsafe-eval`, un nonce distinto en cada pedido, los 14 scripts con el nonce, `nosniff`, `Referrer-Policy` y `Permissions-Policy`;
  - `/api/health`: 404 sin rewrite fuera de desarrollo; en `npm run dev` responde 200 por el rewrite;
  - `/sw.js` sin caché HTTP; `/offline.html` con su CSP sin scripts;
  - en Chromium (Playwright) el SW se activa, la caché `cartio-v1` tiene solo `offline.html` y `/_next/static/*` (ni la página ni `/api`) y, con el servidor apagado, una navegación nueva muestra "Sin conexión".
- El navegador integrado de Claude Desktop no registra service workers ("An unknown error occurred when fetching the script"); en Chromium sí. No es un problema de la app.

### Fase 4 — Vercel, Dependabot y documentación
- `apps/web/vercel.json` (con permiso, es config de despliegue): se sacan `framework`, `installCommand`, `buildCommand` y `outputDirectory`; queda `$schema` y el bloque `routes`.
- Borrar `apps/web/skeleton/` (con permiso).
- Docs: ADR 0013 → "Aceptada" y aclaración de `proxy.ts` para headers (decisión 1); plan de #141 → "Cerrado"; `docs/deployment.md` (preset Next y resultado de la prueba); `apps/web/README.md` (scripts, `proxy.ts`, SW); `docs/stack.md` si alguna versión o `allowScripts` cambió; `docs/design.md` › Pendiente (íconos); comentario de Vite en `tsconfig.base.json`; `CHANGELOG.md` › `[Sin publicar]`; `docs/plans/2026-11-30_project-foundation.md` › Fase 5 (los ítems de este ticket).
- **Pasos del dueño** (no los puedo hacer yo; se documentan en el plan del repo):
  1. GitHub › Settings › Advanced Security: activar *Dependabot alerts* y *Dependabot security updates* **antes** del primer despliegue con Next.
  2. Vercel `cartio-web` › Settings: Framework Preset **Next.js** (root `apps/web` sigue igual).
  3. Abrir el PR y probar la vista previa:
     - `curl -i $PREVIEW/api/health/ready` → `200` desde Render;
     - `curl -i -H "X-Proxy-Secret: falso" $PREVIEW/api/health/ready` → `200` (el `set` del proxy pisa el del navegador; un `403 proxy_required` indicaría que no);
     - SSE: desplegar temporalmente `chore/31-diagnosticos-render` como en el plan de #31 y `curl -N -H "X-Diag-Token: $T" $PREVIEW/api/_diag/sse` → un evento por segundo;
     - `curl -I $PREVIEW/` → CSP con nonce y los headers fijos; `/api/health` conserva los headers de la API.
  4. Si algo de 3 falla: frenar, `proxy.ts` para `/api` con un ADR nuevo (fuera de este plan).
- `/evaluate` antes del PR; commit, push y PR con permiso, `Closes #69`.

**Hecho en la Fase 4 (2026-12-05):**
- `vercel.json` sin `framework`, `installCommand`, `buildCommand` ni `outputDirectory` (solo `routes`), y `skeleton/` borrado. *Después, en #146:* vuelve `installCommand` (`npm ci --include=dev --ignore-scripts`), porque en Vercel el `prepare` de la raíz fallaba sin `husky`.
- Aclaración de `proxy.ts` en el ADR 0013, plan de #141 en "Cerrado", README de la web, CHANGELOG, `docs/deployment.md`, ítems de la Fase 5 del plan base y nota del color en `docs/design.md`.
- *Dependabot alerts* y *security updates*: activadas por el usuario.
- `.playwright-mcp/` al `.gitignore`; el guardia bloqueó su borrado recursivo.
- **Color `cream`:** el usuario lo cambió a `#e3dad8` porque `#fff6e9` se parecía a la página del bootcamp y va a elegir el definitivo después. El manifest, el `themeColor` y `offline.html` se alinearon a `#e3dad8`. Con ese valor, `success` (3,70:1) y `blue` como enlace (4,43:1) no llegan a AA (detalle en `docs/design.md` › Pendiente).
- **Diferido a #146** (decisión del usuario, porque quien despliega no podía hacerlo ahora): el preset en el panel de Vercel, la prueba del proxy en una vista previa (`/api/health/ready`, `X-Proxy-Secret`, headers, SSE) y el ADR 0013 a "Aceptada".

**`/evaluate` (2026-12-05):** sin hallazgos altos. Se resolvieron:
- nonce con `crypto.getRandomValues` (16 bytes) en vez del texto de un UUID, con test de longitud;
- `Strict-Transport-Security` y `Cross-Origin-Opener-Policy: same-origin` en los headers fijos, con test;
- tests del rewrite en desarrollo y de la CSP en desarrollo y producción (`vi.stubEnv`), regla de `/api` sin el `RegExp` propio, íconos del manifest que existen en `public/`, test de inicio sin `toBeDefined`;
- `(await headers()).get('x-nonce')` en el README; referencias a #146 en el ADR 0013, `docs/stack.md`, `docs/deployment.md` y el plan base.

Justificados sin cambio:
- `style-src` sin `'unsafe-inline'`: el build de producción en Chromium no mostró violaciones de CSP en la consola. Si un componente de #70 usa `style=""`, se suma `style-src-attr 'unsafe-inline'`, sin relajar `style-src`.
- Formato de `vercel.json`: lo impone Prettier.
- `NEXT_PUBLIC_MAP_TILES_URL` y `NEXT_PUBLIC_MAP_CENTER` en `apps/web/.env.example`: los usa el mapa (spec 13); el guardia no deja tocar ese archivo.
- `routes` en `vercel.json`: es lo que probó #31 con `transforms`; si falla con el preset de Next, #146 lo resuelve con `proxy.ts` y un ADR.
- Tests de `sw.js`: verificado a mano en Chromium; los tests automáticos van con Playwright.

## Archivos críticos
- Nuevos: `apps/web/next.config.ts`, `apps/web/src/proxy.ts`, `apps/web/app/{layout,page,providers,manifest}.tsx|ts`, `apps/web/public/{sw.js,offline.html,icons/}`, `apps/web/src/styles/globals.css`, `apps/web/src/lib/utils.ts`, `apps/web/components.json`, `apps/web/postcss.config.mjs`, `apps/web/vitest.config.ts`, `apps/web/test/setup.ts`.
- Modificados: `apps/web/{package.json,tsconfig.json,vercel.json,README.md}`, `packages/shared/package.json`, `package.json`, `package-lock.json`, `eslint.config.mjs`, `.gitignore`, `.prettierignore`, `tsconfig.base.json` (comentario), docs listados en Fase 4.
- Reutiliza: tokens de `docs/design.md` › Implementación; `webPaths` de `packages/shared/src/web-paths.ts` (rutas de los mails, que usarán #72/#73); `tsconfig.build.json` de `shared` (ADR 0012); `scripts/run-workspaces.mjs` (ya toma los scripts `build`, `test` y `typecheck` nuevos de la web).

## Verificación
- `npm run build` (shared, api y web), `npm test`, `npm run lint`, `npm run typecheck` en verde desde la raíz.
- `npm run dev`: web en `:5173`, `/api/health` responde por el rewrite (API en `:3000`), cambios en `packages/shared/src` se recompilan.
- `npm run dev:https`: abre en `https://localhost:5173` con el certificado de mkcert; `apps/web/certificates/` queda ignorado (`git status`).
- Build de producción local: PWA instalable, SW con caché cerrada, "Sin conexión" sin red, headers con `curl -I`.
- Vista previa de Vercel: pasos del dueño 3.

## Riesgos
- Next reescribe `tsconfig.json` al arrancar y puede chocar con `exactOptionalPropertyTypes`/`verbatimModuleSyntax` del base: se resuelve en la Fase 1, sin aflojar el base para la API.
- La CSP con `'strict-dynamic'` y nonce depende de que Next ponga el nonce en todos sus scripts: si en `next start` aparece una violación en consola, se ajusta antes de cerrar la Fase 3.
- `min-release-age=3` y `strict-allow-scripts` pueden frenar la instalación: freno y pregunto, sin cambiar `.npmrc`.
