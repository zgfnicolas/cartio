# Workspaces y paquetes

## Estructura
```
cartio/
├── apps/
│   ├── api/          # Express 5 + Drizzle → Render
│   └── web/          # Vite + React → Vercel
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
    ".": "./src/index.ts",
    "./esquemas": "./src/esquemas/index.ts"
  }
}
```
- Solo se puede importar lo que figura en `exports`; cualquier otro camino falla al resolver. Mantené pocas entradas y estables.
- Exportar con nombre desde `index.ts`, sin un `export *` de todo el árbol, deja ver qué es público.

## Cómo se consume `shared` (ADR 0012, propuesta)

El ADR 0012 está en estado "Propuesta" y se verifica en la Fase 1. La opción propuesta:
- `packages/shared` tiene su `tsconfig` con `composite` y compila a `dist`.
- `exports` declara `types` y `default` hacia `dist`, más una condición de desarrollo (por ejemplo `"@cartio/source"`) que apunta a `src/index.ts`. Vite y el editor la usan con `resolve.conditions` y `customConditions`.
- La API compila con `tsc -b`, que construye primero `shared`. En producción, Node ejecuta solo JavaScript.

Lo que ya se sabe y vale para cualquier opción:
- **`tsc` no reescribe `@cartio/shared`:** si `exports` apunta a un `.ts`, el JavaScript compilado lo sigue importando.
- **No incluyas `packages/shared/src` en el `tsconfig` de la API:** cambia la raíz común y mueve la salida (`dist/apps/api/src/server.js`).
- **Sintaxis borrable:** en `shared`, nada de `enum`, `namespace` ni parameter properties (`erasableSyntaxOnly`), porque en desarrollo la API corre los `.ts` directo.

Si la prueba de la Fase 1 sale distinta, se cambia el ADR antes de seguir. No improvises otra configuración.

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
