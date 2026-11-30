# Plan: base del proyecto (semana 1)

Fecha: 2026-11-30 · Issue: — · PR: — · Estado: Pendiente

## Objetivo

Dejar el monorepo funcionando de punta a punta: herramientas, base de datos, API con autenticación, web con el sistema de diseño, y un primer despliegue. Al terminar, el inicio rápido del README funciona en una máquina limpia.

## Contexto que el agente debe leer

- AGENTS.md y CONTRIBUTING.md (idiomas, Gitflow y política de versiones)
- GLOSSARY.md (nombres en inglés de cada término)
- docs/stack.md (versiones exactas)
- docs/sad.md (estructura de la API y conceptos transversales)
- docs/data_model.md
- docs/business_rules.md (RN-20 a RN-22 y RN-40)
- docs/roles.md
- docs/design.md

## Fases

Una fase por vez; una persona revisa antes de liberar la siguiente. Las fases 1 a 4 son de back y la 5 de front; la 5 puede empezar en paralelo apenas termine la fase 1.

### Fase 1 — Herramientas del monorepo · Responsable: Back 1 · Estado: Pendiente
- [ ] `package.json` mínimo en `apps/api`, `apps/web` y `packages/shared` con `"type": "module"` y `engines`
- [ ] Dependencias de desarrollo de la raíz con las versiones de docs/stack.md (verificadas el día de la instalación): `typescript` 6.0.3, `eslint`, `typescript-eslint`, `prettier`, `husky`, `lint-staged`, `@commitlint/cli`, `@commitlint/config-conventional`, `concurrently`
- [ ] `tsconfig.base.json` estricto con `noUncheckedIndexedAccess`; configuración plana de ESLint; husky activado con el script `"prepare": "husky"`, usando los hooks que ya están en `.husky/` (`pre-commit`, `commit-msg` y `pre-push`) y el `commitlint.config.mjs` de la raíz. No correr `husky init`: pisa `.husky/pre-commit`
- [ ] Script `"test:scripts": "node --test \"scripts/**/*.test.mjs\""` en la raíz, incluido en `npm test` (tests del guardia de agentes y del sync)
- [ ] `npm install` para generar el `package-lock.json`
Criterio: `npm run lint` y `npm run typecheck` en verde; un commit dispara lint-staged y commitlint rechaza un mensaje mal formado; un push a `develop` desde la máquina se rechaza.

### Fase 2 — Base de datos · Responsable: Back 2 · Estado: En curso (issue #1, plan docs/plans/1-database-schema.md)
- [ ] `drizzle-orm` 0.45.x, `drizzle-kit` 0.31.x y `pg` en `apps/api`; `drizzle.config.ts` con `casing: 'snake_case'` y `extensionsFilters: ['postgis']`. Incluye el `package.json` y el `tsconfig` mínimos de `apps/api`, adelantados de la Fase 1
- [ ] Migración manual `0000` con `CREATE EXTENSION IF NOT EXISTS postgis;` y `vector;` (`drizzle-kit generate --custom`)
- [ ] Esquema completo (nombres de docs/data_model.md): las 23 tablas, de `users` a `idempotency_keys`. Se amplió desde las 7 tablas iniciales en el issue #1
- [ ] pgAdmin con el servidor local registrado (`docker/pgadmin/servers.json`)
- [ ] Scripts `db:migrate` y `db:seed`; seed mínimo con tipos de comercio y las cuentas de demo
Criterio: `docker compose up -d && npm run db:migrate && npm run db:seed` corre sin errores sobre una base vacía.

### Fase 3 — API base · Responsable: Back 1 · Estado: Pendiente
- [ ] Express 5 con `app.ts` (sin `listen`) y `server.ts`; variables de entorno validadas con Zod
- [ ] `helmet`, `pino-http` con `X-Request-Id`, middleware único de errores en formato RFC 9457
- [ ] OpenAPI generado desde Zod en `/api/docs`; `GET /health`
- [ ] Cierre ordenado con `SIGTERM`; Vitest + Supertest configurados
Criterio: `GET /health` responde 200 con su test en verde.

### Fase 4 — Autenticación · Responsable: Back 1 · Estado: Pendiente
- [ ] Registro con argon2id y verificación de email (Mailpit en local)
- [ ] Login, refresh rotativo con detección de reutilización, logout, recuperación de contraseña
- [ ] Middlewares `requireAuth`, `requireRole`, `requireMembership`; límites de intentos
- [ ] Tests de cada flujo, incluido RN-22
Criterio: los tests de auth en verde; un refresh reutilizado revoca todas las sesiones.

### Fase 5 — Web base · Responsable: Front 1 · Estado: Pendiente
- [ ] Vite + React + TypeScript; Tailwind CSS 4 con los tokens de docs/design.md; `shadcn` inicializado
- [ ] Fontsource (Bricolage Grotesque, Inter, Space Mono); React Router; TanStack Query
- [ ] Proxy de Vite de `/api` a `localhost:3000`; `@vitejs/plugin-basic-ssl` para probar en el celular
- [ ] Cliente HTTP propio sobre `fetch`, tipado con los esquemas de `packages/shared` (ADR 0011), con renovación de sesión ante un 401 y errores RFC 9457
- [ ] Pantallas de registro, verificación, login y recuperación de contraseña
Criterio: un usuario se registra, verifica el email desde Mailpit e inicia sesión.

### Fase 6 — CI y primer despliegue · Responsable: Back 1 · Estado: Pendiente
- [ ] GitHub Actions: `npm ci`, lint, typecheck, tests y `npm run agents:check` en cada PR a `develop` y a `main`
- [ ] GitHub: `develop` como rama por defecto; `main` y `develop` protegidas (PR con 1 aprobación, CI en verde, sin push directo ni force push)
- [ ] Supabase: dos proyectos, prueba y producción (estrategia B, ADR 0010, nota del 2026-11-30); en cada uno, extensiones, Data API desactivada, RLS en todas las tablas y migraciones aplicadas
- [ ] Verificar en la página de precios de Render que dos Web Services gratuitos entran en el cupo mensual de la cuenta, antes de crear el segundo
- [ ] Render: dos Web Services con Node 26, cada uno con la cadena del pooler de su proyecto de Supabase: producción despliega solo desde `main` y prueba desde `develop`
- [ ] Vercel: proyecto de `apps/web`; producción desde `main` con el rewrite de `/api/*` hacia la API de producción, y vistas previas por PR con el rewrite hacia la API de prueba, del mismo sitio para que funcione la cookie de sesión
- [ ] Verificar la versión de PostGIS de Supabase y anotarla en docs/stack.md
- [ ] `docs/deployment.md` con los tres entornos (local, prueba y producción), las variables de cada uno, cómo desplegar, en qué orden se aplican las migraciones y el flujo de release (Gitflow, ADR 0010)
Criterio: registro y login funcionan desde un celular en la URL de producción de Vercel y en una vista previa contra la API de prueba.

## Notas de revisión

—
