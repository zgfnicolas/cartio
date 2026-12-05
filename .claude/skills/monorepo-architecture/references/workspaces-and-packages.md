# Workspaces y paquetes

## Estructura
```
cartio/
├── apps/
│   ├── api/          # Express 5 + Drizzle → Render
│   └── web/          # Next.js (App Router, solo frontend) → Vercel
├── packages/
│   └── shared/       # esquemas Zod y tipos (sin Node ni DOM)
├── docker/db/        # imagen local de PostgreSQL (solo desarrollo y tests)
├── scripts/          # tooling del repo (sync de agentes)
├── package.json      # private, workspaces, scripts que orquestan
├── package-lock.json # único lockfile
└── .nvmrc · .npmrc   # Node 26, engine-strict, save-exact
```
Los `package.json` de cada workspace los crea la Fase 1 del plan base. Los ejemplos usan `@cartio/shared` como nombre: usá el que quede definido.

## Cómo se declara `shared`
```bash
npm install @cartio/shared -w apps/api   # npm lo resuelve al workspace local y crea el symlink
npm install @cartio/shared -w apps/web
```
- npm **no** soporta el protocolo `workspace:*`, que es de pnpm y Yarn. Con `save-exact` queda la versión exacta del workspace (`"0.0.0"`). Si no coincide con la de `packages/shared/package.json`, npm intenta bajar el paquete del registry.
- `shared` lleva `"private": true` y nunca se publica: su versión no significa nada.

## `exports`: la API pública
```json
{
  "name": "@cartio/shared",
  "private": true,
  "type": "module",
  "exports": {
    ".": {
      "@cartio/source": "./src/index.ts",
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    }
  }
}
```
- Solo se puede importar lo que figura en `exports`; cualquier otro camino falla al resolver. Mantené pocas entradas y estables.
- Exportar con nombre desde `index.ts`, sin un `export *` de todo el árbol, deja ver qué es público.

## Cómo se consume `shared` (ADR 0012, aceptado en #29)

- `packages/shared` tiene `tsconfig.json` (typecheck, editor, ESLint y tests) y `tsconfig.build.json` (`composite: true`, `types: []`) que compila a `dist/`.
- `exports` declara `"@cartio/source"` hacia `./src/index.ts`, `"types"` hacia `./dist/index.d.ts` y `"default"` hacia `./dist/index.js`.
- La API compila con `tsc -b tsconfig.build.json`, que construye primero `shared` y emite JavaScript plano a `apps/api/dist/` (arranque en producción: `node apps/api/dist/server.js`).
- En desarrollo y tests, la API corre los `.ts` directo con Node 26 y `--conditions=@cartio/source`, sin necesitar un build previo de `shared`. El editor usa `customConditions: ["@cartio/source"]`. La web (Next.js con Turbopack) no soporta esa condición y consume el `dist`: `npm run dev` corre `tsc -b --watch` sobre `shared` al lado de `next dev` (ADR 0013).

Reglas clave:
- **`tsc` no reescribe `@cartio/shared`:** por eso `"default"` apunta a `./dist/index.js` y el desarrollo usa la condición `"@cartio/source"`.
- **No incluyas `packages/shared/src` en el `tsconfig` de la API:** cambia la raíz común y mueve la salida (`dist/apps/api/src/server.js`).
- **Sintaxis borrable:** en `shared`, nada de `enum`, `namespace` ni parameter properties (`erasableSyntaxOnly`), porque en desarrollo la API corre los `.ts` directo.

## Dependencias fantasma
npm sube (hoist) las dependencias al `node_modules` de la raíz. Por eso `apps/web` puede importar algo declarado solo en `apps/api` y funcionar en local, hasta que un cambio de versión o un deploy lo rompe.
- Cada import de un paquete externo tiene que estar en el `package.json` de ese workspace.
- Se detecta con una regla de ESLint para dependencias no declaradas, como `n/no-extraneous-import` o `import-x/no-extraneous-dependencies`. Sumarla implica agregar una dependencia: proponela.
- El código de una app tampoco usa binarios ni paquetes instalados en la raíz.

## Versiones compartidas
- `zod` y `typescript` en una sola versión para todo el repo. Si `shared` y la API usan versiones mayores distintas de Zod, los esquemas no son compatibles. `npm ls zod` muestra si hay duplicados.
- `zod` va en `dependencies` de `shared` y de cada app que lo importe, con la misma versión exacta.
- Una versión duplicada de una dependencia crítica sin un motivo registrado es un hallazgo. La política de versiones está en `CONTRIBUTING.md`; Dependabot agrupa los PRs (`.github/dependabot.yml`).

## Problemas frecuentes
| Síntoma | Causa probable |
|---|---|
| `Cannot find module '@cartio/shared'` en la API | Falta declararlo en `apps/api/package.json`, o falta correr `npm ci` después del cambio |
| Funciona en local y falla en Render o Vercel | Una dependencia fantasma, el build de la API sin resolver `shared` como fija el ADR 0012, o un import fuera de `exports` |
| `ERR_PACKAGE_PATH_NOT_EXPORTED` | Se importa un camino que `exports` no declara |
| Node falla con un `enum` en `shared` | La opción de fuente con type stripping no admite sintaxis que no se pueda borrar |
| Una dependencia nueva cambia el lockfile en muchos lugares | Se instaló sin `-w` o en la raíz |
