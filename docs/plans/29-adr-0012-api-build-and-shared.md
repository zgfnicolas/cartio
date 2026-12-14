# Plan: prueba y aceptación del ADR 0012

Fecha: 2026-12-01 · Issue: #29 (spec #14) · Rama: `chore/29-build-api-y-paquete-compartido` · Estado: Listo para PR (`/evaluate` resuelto)

## Contexto

El ticket #28 dejó listas las herramientas base del monorepo (`tsconfig.base.json`, ESLint plano, Prettier, husky, `scripts/run-workspaces.mjs`), pero quedaron abiertas las dos definiciones del [ADR 0012](../adr/0012-api-build-and-shared-source.md) que bloquean el arranque de la API (#30) y el resto de las fases 3 a 5:

1. **Cómo se compila `apps/api` para producción** (hoy `apps/api/tsconfig.json` tiene `noEmit: true` y confía en el type stripping de Node 26 para seed/tests).
2. **Cómo compila y expone su API pública `packages/shared`** para que lo consuman la API en desarrollo/producción, la web en Vite y el editor.

Estado actual de los archivos involucrados:

| Archivo | Estado hoy |
|---|---|
| `packages/shared/package.json` | Mínimo (`@cartio/shared`, `private`, `type: module`, `engines`). Sin `exports`, sin `zod`, sin scripts |
| `packages/shared/tsconfig.json` | Solo extiende `tsconfig.base.json` e incluye `src` (no existe `src/` todavía) |
| `apps/api/tsconfig.json` | Extiende la base con `allowImportingTsExtensions`, `rewriteRelativeImportExtensions`, `erasableSyntaxOnly`, `noEmit: true` |
| `apps/api/package.json` | Sin `@cartio/shared`, sin `zod`, sin script `build` ni `start` |
| `apps/web/tsconfig.json` | Solo extiende la base. **Vite todavía no está instalado** (llega en #69, que corre en paralelo a #29) |
| `package.json` (raíz) | `"build": "npm run build --workspaces --if-present"` (pendiente de pasar a `scripts/run-workspaces.mjs`) |

### Nota importante sobre Vite (#69)
El ADR 0012 pide verificar que la web compila con Vite, pero en el grafo de dependencias (#119) `#29` depende solo de `#28` y **no** de `#69` (web base con Vite). Para no mezclar alcance ni instalar Vite fuera de `#69`:
- En este ticket se verifica la resolución de `@cartio/shared` por la condición `"@cartio/source"` con TypeScript (`customConditions`) y Node 26, y se deja listo `apps/web/tsconfig.json`.
- La confirmación final dentro de Vite (`resolve.conditions: ['@cartio/source']`) queda anotada como verificación explícita al cerrar `#69` (o se ejecuta acá mismo si `#69` ya estuviera mergeado en `develop`).

## Decisiones a validar (Opción 1 del ADR 0012)

Se prueba primero la **Opción 1** (sin nuevas dependencias de build):

- `packages/shared` compila a `dist/` con `composite: true`, `declaration: true` y `declarationMap: true`, manteniendo `erasableSyntaxOnly: true` (para que siga siendo compatible con type stripping en desarrollo).
- `packages/shared/package.json` declara `exports` con tres entradas en este orden:
  ```json
  "exports": {
    ".": {
      "@cartio/source": "./src/index.ts",
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    }
  }
  ```
- `apps/api` agrega `tsconfig.build.json` que extiende `./tsconfig.json`, habilita la emisión (`noEmit: false`, `rootDir: "src"`, `outDir: "dist"`), excluye `**/*.test.ts` y `drizzle.config.ts`, desactiva `customConditions` (`[]`) y referencia `../../packages/shared`.
- `apps/api` compila con `tsc -b tsconfig.build.json`: TypeScript construye primero `packages/shared/dist` y luego `apps/api/dist`, reescribiendo los `.ts` relativos a `.js` (`rewriteRelativeImportExtensions: true`).
- En desarrollo (`typecheck`, ESLint y editor), `apps/api/tsconfig.json` usa `"customConditions": ["@cartio/source"]` para leer `packages/shared/src` directo sin build previo.

### Plan B (solo si la Opción 1 falla)
Si TypeScript 6.0.3 presenta alguna incompatibilidad entre `composite`, `rewriteRelativeImportExtensions` y `tsc -b`, o si el layout de `dist` no queda limpio, se detiene la fase, se documenta el fallo y se propone pasar a la **Opción 2** (bundler `esbuild` o `tsup`, pidiendo OK previo por la dependencia).

## Dependencias (requieren OK antes de instalar)

| Paquete | Versión (`docs/stack.md`) | Workspaces | Motivo |
|---|---|---|---|
| `zod` | `4.6.7` (verificar parches con ≥ 1 mes el día de la instalación; mín. seguro `4.6.6`) | `packages/shared` y `apps/api` | Esquema mínimo en `shared` y validación compartida (una sola versión en todo el monorepo: `npm ls zod` sin duplicados) |
| `@cartio/shared` | `0.0.0` (workspace local) | `apps/api` | Enlace del workspace en `apps/api/package.json` |

Ninguna suma scripts de instalación; se valida con `npm install-scripts ls` y `npm audit --omit=dev`.

## Fases

Un agente ejecuta una fase por vez y se detiene para revisión.

### Fase 0 — Rama y dependencias · Estado: Hecha (en revisión)
1. [x] Verificar el estado del working tree en `develop` (quedaron sin tocar los cambios locales previos en `.agents/hooks.json` e `.impeccable/hook.cache.json`).
2. [x] Cortar la rama `chore/29-build-api-y-paquete-compartido` desde `develop`.
3. [x] Con OK del usuario, instalar `zod@4.6.7` en `packages/shared` y `apps/api` (`-w packages/shared`, `-w apps/api`) y vincular `@cartio/shared` en `apps/api` (`npm install @cartio/shared -w apps/api`).
4. [x] Verificar:
   - `npm ls zod` muestra una sola versión (`4.6.7`, deduped) sin duplicados;
   - `npm install-scripts ls` da vacío (`No packages with unreviewed install scripts.`);
   - `npm audit --omit=dev` da `0 vulnerabilities`.

### Fase 1 — Configurar y compilar `packages/shared` · Estado: Hecha (en revisión)
1. [x] Crear `packages/shared/src/` con `healthResponseSchema` (`src/health.ts`), re-exportado con nombre desde `src/index.ts` (sin `export *`, solo Zod y TypeScript, sintaxis borrable).
2. [x] Separar `packages/shared/tsconfig.json` (typecheck, editor y ESLint, incluye tests, `types: ["node"]`, `noEmit: true`) y `packages/shared/tsconfig.build.json` (`composite: true`, `declaration: true`, `declarationMap: true`, `rootDir: "src"`, `outDir: "dist"`, `types: []`, excluye `src/**/*.test.ts`).
3. [x] Configurar `packages/shared/package.json` con `exports` (`"@cartio/source"`, `"types"`, `"default"`) y scripts `build`, `typecheck` y `test`.
4. [x] Agregar test unitario en `packages/shared/src/health.test.ts` (2 casos).
5. [x] Verificar:
   - `npm run build -w packages/shared` emite `dist/{index,health}.{js,d.ts,d.ts.map}` sin `.ts` de fuente ni tests; `dist/index.js` reescribe a `./health.js` (nota a verificar en Fase 2: `dist/index.d.ts` conserva `'./health.ts'`);
   - `npm run typecheck`, `npm run lint` y `npm test` (85 + 19 + 2 = 106 tests) en verde.

### Fase 2 — Build de `apps/api` y pruebas del ADR 0012 · Estado: Hecha (en revisión)
1. [x] Declarar `@types/node@26.6.6` en `devDependencies` de `packages/shared/package.json` (sin dependencia fantasma; `npm audit --omit=dev` en 0).
2. [x] Actualizar `apps/api/tsconfig.json` y `apps/web/tsconfig.json` agregando `"customConditions": ["@cartio/source"]`.
3. [x] Crear `apps/api/tsconfig.build.json` (`extends: "./tsconfig.json"`, `customConditions: []`, `rootDir: "src"`, `outDir: "dist"`, `noEmit: false`, `references: [{ "path": "../../packages/shared/tsconfig.build.json" }]`, excluye `src/**/*.test.ts`).
4. [x] Agregar `"build": "tsc -b tsconfig.build.json"` en `apps/api/package.json`, sumar `--conditions=@cartio/source` a `test` y `db:seed` de la API, y pasar `"build"` de la raíz a `node scripts/run-workspaces.mjs build`.
5. [x] Crear consumo real en `apps/api/src/health.ts` (`buildHealthPayload`) y `apps/api/src/health.test.ts` (2 tests: validación con `healthResponseSchema` y rechazo de deep imports con `ERR_PACKAGE_PATH_NOT_EXPORTED`).
6. [x] Batería de verificación del ADR 0012 (todos en verde):
   - **Build en limpio:** tras `tsc -b tsconfig.build.json --clean`, `npm run build -w apps/api` compiló `packages/shared/dist` y `apps/api/dist` en orden y resolvió `packages/shared/dist/index.d.ts` sin errores en TS 6.0.3;
   - **Cero `.ts` en producción:** búsqueda sobre todos los `.js` de `apps/api/dist/` y `packages/shared/dist/` dio 0 coincidencias (`./enums.ts` → `./enums.js`, `@cartio/shared` intacto);
   - **Layout de `dist/`:** `apps/api/dist/health.js` y `apps/api/dist/db/...` (sin anidar `apps/api/src/`); `packages/shared/dist/{index,health}.{js,d.ts,d.ts.map}`;
   - **Arranque en Node 26 desde la raíz (como Render):** `node apps/api/dist/health.js` sin flags de desarrollo salió con código 0;
   - **Modo desarrollo (punto abierto del ADR):** con `packages/shared/dist` limpio, `node --conditions=@cartio/source --test apps/api/src/health.test.ts` pasó los 2 tests — confirmado que Node 26 aplica type stripping sobre el symlink del workspace;
   - **Bloqueo de deep imports:** `@cartio/shared/src/index.ts` rechazado con `ERR_PACKAGE_PATH_NOT_EXPORTED`;
   - **Checks globales:** `npm run build`, `npm run typecheck`, `npm run lint`, `npm test` (85 + 21 + 2 = 108 tests) y `npm run agents:check` en verde.

### Fase 3 — Aceptación del ADR 0012, documentación y cierre · Estado: Hecha (pendiente de /evaluate y PR)
1. [x] Actualizar [docs/adr/0012-api-build-and-shared-source.md](../adr/0012-api-build-and-shared-source.md) a **Aceptada** con los resultados medidos, comandos de build/start y layout exacto de `dist/`.
2. [x] Actualizar [docs/deployment.md](../deployment.md) › Render (API) fijando `node apps/api/dist/server.js`.
3. [x] Actualizar [docs/plans/2026-11-30_project-foundation.md](2026-11-30_project-foundation.md) marcando la Fase 1 y el #29 como hechos.
4. [x] Actualizar [docs/stack.md](../stack.md) y [docs/sad.md](../sad.md) reflejando el ADR 0012 aceptado y `@types/node` 26.6.6 en `devDependencies` de `shared`.
5. [x] Con OK del usuario, actualizar `.agents/skills/monorepo-architecture/` y correr `npm run agents:sync`.
6. [x] Agregar entrada en [CHANGELOG.md](../../CHANGELOG.md).
7. [x] Verificación final (`npm run build`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run agents:check`) y `/evaluate` completados: resueltos los 5 hallazgos medios (plan base Fase 3, `dist/index.d.ts` verificado con `tsc --noEmit` en `nodenext`/`bundler` sin `@cartio/source` ni `allowImportingTsExtensions`, `apps/web/tsconfig.json` con `allowImportingTsExtensions` y `noEmit`, y skills `js-project-configuration` y `monorepo-architecture` sincronizadas) y 2 bajos (`describe('@cartio/shared')` en `health.test.ts`, y `npm run build` en `AGENTS.md`/`CONTRIBUTING.md`). Listo para commit y PR con `Closes #29`.

## Fuera de alcance
- Instalar Express, levantar `app.ts`/`server.ts` o crear `/api/health`: ticket #30.
- Instalar Vite, React o configurar `resolve.conditions` en `apps/web/vite.config.ts`: ticket #69.
- Agregar workflows de CI en `.github/workflows/`: ticket #105.
- Definir esquemas de dominio de módulos (auth, merchants, stamps, etc.): los agrega cada ticket cuando los necesita.

## Riesgos y mitigaciones
- **Incompatibilidad de `composite` + `rewriteRelativeImportExtensions` en TS 6.0.3:** si `tsc -b` emite `.ts` en algún `.d.ts` o rechaza la combinación, se evalúa separar `tsconfig.build.json` en `shared` o pasar a la Opción 2 (bundler).
- **ESLint `projectService` con `tsconfig.build.json` y `dist/`:** `eslint.config.mjs` ya ignora `**/dist/`, pero conviene verificar en la Fase 1 y 2 que `eslint .` no falle con archivos nuevos en `packages/shared/src` ni con `tsbuildinfo`.
- **`.gitignore`:** verificar que `**/dist` y `*.tsbuildinfo` estén ignorados por Git antes de commitear.
