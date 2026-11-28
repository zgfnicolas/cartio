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

## Fuente `.ts` o `dist`: decisión abierta
La web (Vite) compila TypeScript venga de donde venga, pero la API corre en Node en runtime. La forma de `exports` depende de cómo arranque la API, y eso lo define la Fase 3. **No la tomes por tu cuenta: proponela.**

| Opción | Cómo | A favor | En contra |
|---|---|---|---|
| Fuente | `exports` apunta a `.ts`. Vite lo compila; la API lo corre con el type stripping de Node o lo compila en su build | Sin paso de build ni `dist` desactualizado | Node solo quita tipos "borrables": nada de `enum`, `namespace` ni parameter properties (`erasableSyntaxOnly` en el tsconfig). Los imports relativos llevan `.ts`. Verificá cómo trata Node un paquete enlazado por symlink desde `node_modules` |
| Compilado | `tsc` a `dist/` con `.d.ts`; `exports` con `types` y `default` | Node corre JS plano; el mismo artefacto en todos lados | Hay que compilar `shared` antes que las apps, en `npm run build` y en `dev` |
| Condición propia | `exports` con una condición (`"@cartio/source": "./src/index.ts"`) además de `types` y `default`. TypeScript con `customConditions` y Vite con `resolve.conditions` | El editor y Vite leen la fuente, Node lee `dist` | Más configuración que mantener |

Con la opción compilada hay que cuidar el orden. `npm run build --workspaces` sigue el orden del array `workspaces` del `package.json` raíz, y ahí `apps/*` va antes que `packages/*`. Si las apps necesitan el `dist` de `shared`, el script raíz lo compila primero (`npm run build -w packages/shared && ...`).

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
| Funciona en local y falla en Render o Vercel | Una dependencia fantasma, el `dist` de `shared` sin compilar en el build, o un import fuera de `exports` |
| `ERR_PACKAGE_PATH_NOT_EXPORTED` | Se importa un camino que `exports` no declara |
| Node falla con un `enum` en `shared` | La opción de fuente con type stripping no admite sintaxis que no se pueda borrar |
| Una dependencia nueva cambia el lockfile en muchos lugares | Se instaló sin `-w` o en la raíz |
