# 12. Cómo se compila la API y cómo consume packages/shared

Fecha: 2026-11-30
Estado: Propuesta. Se acepta en la Fase 1 del plan base, después de probar las dos opciones.

## Contexto
Hay dos decisiones abiertas que bloquean las fases 3 a 5:
- **La API no tiene scripts de build ni de arranque.** Su `tsconfig.json` tiene `noEmit` y confía en que Node ejecute los `.ts` directo (type stripping).
- **`packages/shared` no definió cómo lo consumen las apps.**

Lo que se sabe:
- **Vite** compila TypeScript de cualquier origen: la web puede consumir `shared` como fuente `.ts` sin más.
- **`tsc` no reescribe los especificadores de paquete.** Si la API importa `@cartio/shared` y `shared` exporta `src/index.ts`, el JavaScript compilado de la API sigue importando ese `.ts` en producción.
- **Compilar `shared` dentro de la API** (incluyéndolo en el `tsconfig` de la API) cambia la carpeta raíz común. La salida deja de ser `dist/server.js` y pasa a algo como `dist/apps/api/src/server.js`.
- **Sin verificar:** si Node 26 ejecuta con type stripping un `.ts` de un paquete enlazado por symlink desde `node_modules`. Node resuelve el symlink a `packages/shared/src`, fuera de `node_modules`, así que podría funcionar.

## Opciones consideradas
1. **`shared` compilado con referencias de proyecto.**
   - `packages/shared` tiene su propio `tsconfig` con `composite` y compila a `dist`.
   - `exports` declara `types` y `default` hacia `dist`, más una condición para desarrollo que apunta a `src` (por ejemplo `"@cartio/source"`). Vite y el editor la usan con `resolve.conditions` y `customConditions`.
   - La API compila con `tsc -b`, que construye primero `shared`. En producción, Node lee el `dist` de los dos.
2. **Bundler para la API** (esbuild o tsup).
   - Empaqueta la API y el `shared` que usa en un solo archivo de `dist`.
   - `shared` exporta su fuente `.ts`.
   - Suma una dependencia de desarrollo.
3. **Type stripping en producción.** La API y `shared` corren como `.ts` en Render, sin build. Depende del punto sin verificar del contexto, y de que todo el código use solo sintaxis que se pueda borrar.

## Decisión propuesta
**Opción 1**, si la prueba de la Fase 1 sale bien. Si no, la opción 2.

Prueba de la Fase 1, en la rama de esa fase:
1. Armar `shared` con un esquema Zod mínimo y la configuración de la opción 1.
2. Compilar la API con `tsc -b` y arrancarla con Node 26 desde la raíz del repo, como lo hará Render.
3. Verificar que el JavaScript de producción no importa ningún `.ts`, que la web compila con Vite y que los tipos se ven en el editor.
4. Anotar acá el resultado, el comando de build, el comando de arranque y el layout de `dist`, y pasar el estado a "Aceptada".

## Motivos
- La opción 1 no suma dependencias: usa solo `tsc`, que ya verifica tipos.
- En producción Node ejecuta JavaScript plano, sin depender de cómo trata los `.ts` enlazados.
- La condición de desarrollo evita tener que compilar `shared` para trabajar en la web o en el editor.

## Consecuencias
- (+) Un solo `tsc` para verificar tipos y compilar.
- (−) `shared` necesita su build antes que la API, en Render y en el CI (`tsc -b` lo ordena solo).
- (−) Más configuración que exportar la fuente directo: `exports` con condiciones, `customConditions` y `resolve.conditions`.
- **Pendientes:**
  - el comando de arranque de Render (`docs/deployment.md`) se fija con el resultado de la prueba;
  - cierra la decisión que la skill `monorepo-architecture` marcaba como abierta, cuando se acepte.
