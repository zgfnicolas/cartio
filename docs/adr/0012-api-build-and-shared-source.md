# 12. Cómo se compila la API y cómo consume packages/shared

Fecha: 2026-11-30 · Aceptada: 2026-12-01 (#29)
Estado: Aceptada

## Contexto
Hay dos decisiones abiertas que bloquean las fases 3 a 5:
- **La API no tiene scripts de build ni de arranque.** Su `tsconfig.json` tiene `noEmit` y confía en que Node ejecute los `.ts` directo (type stripping).
- **`packages/shared` no definió cómo lo consumen las apps.**

Lo que se sabe:
- **Vite** compila TypeScript de cualquier origen: la web puede consumir `shared` como fuente `.ts` sin más.
- **`tsc` no reescribe los especificadores de paquete.** Si la API importa `@cartio/shared` y `shared` exporta `src/index.ts`, el JavaScript compilado de la API sigue importando ese `.ts` en producción.
- **Compilar `shared` dentro de la API** (incluyéndolo en el `tsconfig` de la API) cambia la carpeta raíz común. La salida deja de ser `dist/server.js` y pasa a algo como `dist/apps/api/src/server.js`.
- **Verificado en #29 (Node 26):** ejecutando `node --conditions=@cartio/source`, Node 26 sí aplica type stripping sobre los `.ts` de `@cartio/shared` enlazados por symlink desde `node_modules` (sin necesidad de compilar `shared` antes para tests ni desarrollo). Aun así, producción corre JavaScript plano compilado.

## Opciones consideradas
1. **`shared` compilado con referencias de proyecto.**
   - `packages/shared` tiene `tsconfig.json` (typecheck/ESLint/tests, `noEmit: true`) y `tsconfig.build.json` (`composite: true`, `types: []`) que compila a `dist`.
   - `exports` declara `"@cartio/source"` hacia `./src/index.ts`, `"types"` hacia `./dist/index.d.ts` y `"default"` hacia `./dist/index.js`.
   - La API compila con `tsc -b tsconfig.build.json`, que construye primero `shared`. En producción, Node lee el `dist` de los dos. En desarrollo y tests, Node usa `--conditions=@cartio/source` y el editor/Vite usan `customConditions` / `resolve.conditions`.
2. **Bundler para la API** (esbuild o tsup).
   - Empaqueta la API y el `shared` que usa en un solo archivo de `dist`.
   - `shared` exporta su fuente `.ts`.
   - Suma una dependencia de desarrollo.
3. **Type stripping en producción.** La API y `shared` corren como `.ts` en Render, sin build. Descartada: ata producción a la sintaxis borrable y al comportamiento del loader con symlinks.

## Decisión
**Opción 1** (`packages/shared` compilado con referencias de proyecto y `tsc -b` en `apps/api`).

### Resultado de la prueba (#29, 2026-12-01)
- **Build:** `npm run build -w apps/api` (`tsc -b tsconfig.build.json`), o `npm run build` desde la raíz (`scripts/run-workspaces.mjs build`). En limpio (`--clean`), `tsc -b` construye primero `packages/shared/dist` y luego `apps/api/dist`.
- **Arranque en producción (Render):** `node apps/api/dist/server.js` (desde la raíz del repo, sin flags de desarrollo; `server.ts` se crea en #30). Validado con `node apps/api/dist/health.js` resolviendo `@cartio/shared` a `packages/shared/dist/index.js`.
- **Layout de `dist/`:**
  - `apps/api/dist/` — plano respecto a `src/` (`dist/health.js`, `dist/db/...`, y `dist/server.js` en #30; sin anidar `dist/apps/api/src/`).
  - `packages/shared/dist/` — `{index,health}.{js,d.ts,d.ts.map}` (excluye `src/**/*.test.ts`).
- **Cero `.ts` en producción:** 0 imports `.ts` en todos los `.js` emitidos en `apps/api/dist/` y `packages/shared/dist/`. `packages/shared/dist/index.d.ts` conserva `'./health.ts'`, y quedó verificado con `tsc --noEmit` (bajo `nodenext` y `bundler`, sin `@cartio/source`, sin `references` y sin `allowImportingTsExtensions`) que TypeScript resuelve el `.d.ts` sin errores.
- **Desarrollo y tests sin build previo:** con `packages/shared/dist` borrado, `node --conditions=@cartio/source --test apps/api/src/health.test.ts` corrió en verde. Los scripts `test` y `db:seed` de `apps/api` (y `dev` en #30) incluyen `--conditions=@cartio/source`.
- **API pública cerrada:** importar `@cartio/shared/src/index.ts` falla en Node con `ERR_PACKAGE_PATH_NOT_EXPORTED`.
- **Web (Vite):** `apps/web/tsconfig.json` ya declara `"customConditions": ["@cartio/source"]`, `"allowImportingTsExtensions": true` y `"noEmit": true`. Como Vite llega en #69, la prueba con `moduleResolution: "bundler"` y `resolve.conditions: ['@cartio/source']` en `vite.config.ts` queda como verificación de cierre de #69.

## Motivos
- La opción 1 no suma dependencias: usa solo `tsc`, que ya verifica tipos.
- En producción Node ejecuta JavaScript plano, sin depender de cómo trata los `.ts` enlazados.
- La condición de desarrollo evita tener que compilar `shared` para trabajar en la web o en el editor.

## Consecuencias
- (+) Un solo `tsc` para verificar tipos y compilar.
- (−) `shared` necesita su build antes que la API, en Render y en el CI (`tsc -b` lo ordena solo).
- (−) Más configuración que exportar la fuente directo: `exports` con condiciones, `customConditions` y `resolve.conditions`.
- **Cierres:**
  - el comando de arranque de Render (`docs/deployment.md`) quedó fijado en `node apps/api/dist/server.js`;
  - la skill `monorepo-architecture` refleja el ADR como aceptado;
  - queda por confirmar `resolve.conditions: ['@cartio/source']` dentro de Vite al implementar #69.

## Nota (2026-12-05)
La web pasó de Vite a Next.js (ADR 0013). Turbopack, el compilador por defecto de Next 16, no soporta condiciones propias de `exports`, así que **la web no usa `"@cartio/source"`**: consume el `dist` de `packages/shared`, igual que la API en producción. En desarrollo, `tsc -b --watch` lo recompila al lado de `next dev`; en Vercel, `shared` se compila antes de `next build`. El cierre pendiente sobre `resolve.conditions` de Vite en #69 queda sin efecto. La API sigue como dice este ADR.
