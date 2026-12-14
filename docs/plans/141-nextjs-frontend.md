# Plan: frontend con Next.js en vez de Vite

Fecha: 2026-12-05 · Issue: #141 · Rama: `docs/141-migrar-web-a-nextjs` · Estado: Cerrado (lo cierra #69, que armó la web con Next.js)

## Contexto
La web estaba planificada con React + Vite + React Router y todavía no tiene código: `apps/web` solo tiene el esqueleto de #31 (`skeleton/index.html` y `vercel.json`). El equipo decidió pasarla a Next.js (App Router) como **frontend puro**. Express sigue siendo el único backend; Next no accede a la base, no tiene reglas de negocio y no importa nada de `apps/api`. Lo único compartido es `packages/shared`.

Las decisiones se tomaron en una sesión de preguntas el 2026-12-04 y quedan en el ADR 0013. Las versiones se verificaron en el registro de npm y en los security advisories de GitHub ese día.

## Decisiones
1. **Next con servidor en Vercel (App Router), no export estático ni Pages Router.** Mitigaciones: sin Server Actions, `images.unoptimized: true`, sin `next/og`, Next y React al día por la excepción de seguridad.
2. **Sesión solo en el cliente.** El ADR 0004 no cambia: las pantallas con sesión son Client Components; el layout que exige sesión intenta el refresh al montar; no se usa `proxy.ts` para proteger rutas.
3. **Proxy de `/api` con `apps/web/vercel.json`** (`routes` + `transforms`, probado en #31 con el preset `Other`). Falta confirmarlo con el preset de Next en #69; si falla, `proxy.ts` con un ADR. En local, rewrite de `next.config.ts` solo en desarrollo.
4. **La web consume el `dist` de `packages/shared`.** Turbopack no soporta la condición `@cartio/source`. En desarrollo corre `tsc -b --watch` al lado de `next dev`; en Vercel se compila `shared` antes de `next build`.
5. **Metadatos de la ficha en el servidor** (`generateMetadata`, US 16), con 2 s de tope, caché de 1 h y respaldo genérico si la API no responde. Llama a Render directo con `API_ORIGIN` y `PROXY_SECRET`, que son solo de servidor.
6. **El resto de los datos sale del navegador** con TanStack Query, para conservar RNF-10 y los límites por IP.
7. **Librerías del navegador** (mapa, lector de QR, QR del cliente, cámara, GPS) en Client Components; el mapa y el lector con `next/dynamic` y `ssr: false`. El `.wasm` de `barcode-detector` se copia a `public/` en el build. `react-leaflet` se mantiene, con su licencia Hippocratic-2.1 anotada.
8. **PWA con `app/manifest.ts` y un service worker propio**, sin Serwist: `/_next/static` en caché, página "Sin conexión" y `/api` siempre por red.
9. **Asistente:** lector propio del SSE sobre `fetch` y `ReadableStream`, con los eventos validados con los esquemas de `packages/shared` (ADR 0011). Sin Vercel AI SDK; la API no cambia.
10. **HTTPS en desarrollo:** `npm run dev` sin HTTPS; `dev:https` con `next dev --experimental-https` para el celular.
11. **Variables:** `NEXT_PUBLIC_MAP_TILES_URL` y `NEXT_PUBLIC_MAP_CENTER`; sin URL de API configurable (`/api/v1` es una constante); `API_ORIGIN` y `PROXY_SECRET` solo de servidor.
12. **ESLint:** `@next/eslint-plugin-next` sumado a la config de la raíz, sin `eslint-config-next`.
13. **Tests:** Vitest + Testing Library + MSW + jsdom para Client Components, hooks, el cliente HTTP, el parser del SSE y `generateMetadata`; Playwright con `next build && next start -p 5173` para lo demás.
14. **Fuentes con `next/font/google`.** Mismas familias, pesos y tokens.
15. **next 16.4.6** por la excepción de seguridad (mínimo seguro 16.4.5) y react 19.3.1.
16. **Lista de librerías** en `docs/stack.md` › Web.
17. **Segmentos de ruta en español** (`app/verificar-email`, `app/comercios/[slug]`), como excepción del ADR 0009: la URL es texto que lee una persona y ya sale de `webPaths`. Los grupos de rutas, componentes, hooks y `lib/` siguen en inglés.
18. **Notas en los ADR 0010 y 0012** que remiten al 0013, sin reescribirlos.
19. **Puerto 5173** en desarrollo (`next dev -p 5173`), así la API no cambia.

## Pasos
- [x] Con permiso: issue #141 (lo creó el usuario porque el guardia bloqueó el comando) y rama desde `origin/develop` (`86456a5`, el merge de #140).
- [x] ADR 0013 y este plan.
- [x] `docs/sad.md`, `docs/stack.md`, `docs/deployment.md`, `docs/design.md`, `AGENTS.md`, `README.md`, `apps/web/README.md` y la Fase 5 del plan base.
- [x] `apps/web/.env.example`: lo editó el usuario, porque el guardia lo trata como archivo de secretos.
- [x] Notas al final de los ADR 0010 y 0012.
- [x] `.agents/`: reglas, skills y agentes propios de Cartio que asumen Vite; `npm run agents:sync`. Además de la lista acordada, se corrigieron menciones en `react-interface-engineering/references/state-and-effects.md`, `web-performance-resilience/references/cache-map.md` y `cicd-github-actions/references/deploy-and-rollback.md`, y ejemplos con `<Link to>`, `<Outlet />` o `VITE_*` en `forms-and-components.md`, `html-and-components.md`, `shadcn.md`, `perception-and-decision.md` y `postgresql-engineering/references/operations-and-security.md`.
- [x] `CHANGELOG.md` › `[Sin publicar]`: una entrada.
- [x] `npm test`, `npm run lint`, `npm run typecheck` y `npm run agents:check` en verde (los tests de la API necesitan `npm run build` antes, para que exista `packages/shared/dist`).
- [x] `/evaluate`: sin hallazgos altos. Se resolvieron los medios (comentarios de Vite en `apps/web/tsconfig.json` y `apps/web/skeleton/index.html`; en el ADR 0013, validación del `slug`, headers de seguridad, rotación de `PROXY_SECRET`, alertas de Dependabot y alcance del service worker) y los bajos (nota en el ADR 0009, aclaración en `docs/sad.md`, certificados de mkcert en `apps/web/README.md`). Queda sin tocar el título de un test de la API que dice "la web de Vite" (`apps/api/src/lib/mail/mail-config.test.ts`): se cambia cuando se toque ese archivo.
- [x] Con permiso: commit y merge de `origin/develop` (#142 y #143) en la rama.
- [ ] Con permiso: push y PR hacia `develop` con `Closes #141`.
- [ ] Después de aprobado el PR: editar los issues abiertos #21, #22, #23, #24, #25 y #26 (solo la parte web), #69, #71, #72, #73, #75, #76, #80, #85, #97, #102, #105, #106 y #107.

## Criterios que se suman a #69 al editar el issue
- Proxy con el preset de Next: header, `/api/health/ready`, SSE en una vista previa, y que un `X-Proxy-Secret` del navegador no pise el del proxy.
- Headers de seguridad del ADR 0013 (CSP con nonce, `frame-ancestors`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`) con su prueba.
- *Dependabot alerts* y *security updates* activas antes del primer despliegue con Next.
- `generateMetadata` valida el `slug` y responde `notFound()` si no es válido, con test.
- Service worker con lista cerrada de rutas en caché.
- `tsconfig.json` de la web sin `customConditions`; `apps/web/certificates/` en el `.gitignore`.

## Fuera de este ticket
- Código y configuración de `apps/web` (`package.json`, `tsconfig.json`, `next.config.ts`, `vercel.json`, script `dev` de la raíz, `eslint.config`): van en #69.
- `docs/plans/31-deployed-skeleton.md` no se toca: es el plan de un ticket cerrado. Su decisión 3 la reemplaza el ADR 0013.
- Las skills de terceros que nombran a Vite solo como ejemplo (`impeccable`, `modern-web-guidance`, `security-audit`, `writing-for-agents`, `to-questionnaire`).

## Verificación
- `grep` de `vite`, `VITE_`, `react-router`, `fontsource`, `plugin-pwa` y `basic-ssl` en los docs propios: sin resultados fuera de ADR viejos, planes cerrados, la lista de descartados y Vitest.
- `git diff origin/develop --stat` no toca `apps/api/**` ni `packages/shared/**`.
