# Tooling, límites, antipatrones y Definition of Done

## tsconfig
Cartio tiene un `tsconfig.base.json` estricto que extienden los workspaces. Estos son los flags recomendados. Si falta alguno, proponelo en el PR; no cambies la base sin avisar, porque afecta a todos los workspaces.

```jsonc
{
  "compilerOptions": {
    "target": "es2024",
    "module": "nodenext",                  // API. La web (Next.js) usa "preserve" + "moduleResolution": "bundler"
    "strict": true,
    "noUncheckedIndexedAccess": true,      // arr[i] y record[k] son T | undefined
    "exactOptionalPropertyTypes": true,    // `x?: T` no acepta undefined explícito
    "noImplicitOverride": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noPropertyAccessFromIndexSignature": true,
    "verbatimModuleSyntax": true,          // `import type` obligatorio para tipos
    "erasableSyntaxOnly": true,            // compatible con el type stripping de Node
    "isolatedModules": true,
    "skipLibCheck": true
  }
}
```
- Si Node ejecuta `.ts` directo (type stripping): imports con extensión `.ts`, `rewriteRelativeImportExtensions: true`, subpath imports (`#src/*`) en lugar de `paths`, y type-check en CI con `tsc --noEmit`.
- TS 7 (`tsgo`) trata como errores las deprecaciones de 6.0: migrá primero a 6.0 sin warnings.

## ESLint (configuración plana, type-aware)
```js
// eslint.config.js (extracto)
import tseslint from 'typescript-eslint';
export default tseslint.config(
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    rules: {
      'max-lines': ['error', { max: 1000, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['warn', { max: 80, skipBlankLines: true, skipComments: true }],
      'max-params': ['error', 4],
      'max-depth': ['error', 3],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/only-throw-error': 'error',
    },
  },
);
```
Las reglas de promesas completas están en `node-backend-engineering`. `eslint-plugin-sonarjs` (complejidad cognitiva) y `dependency-cruiser` o `knip` (ciclos y código muerto) son dependencias nuevas: proponelas, no las instales sin confirmación (AGENTS.md › Límites).

## Límites medidos
| Métrica | Objetivo | Límite |
|---|---|---|
| Líneas por archivo | ≤ 400 | 1000 |
| Líneas por función | ≤ 40 | 80 |
| Parámetros posicionales | ≤ 3 (después, un objeto) | 4 |
| Profundidad de anidamiento | ≤ 2 | 3 |
| Complejidad cognitiva por función | ≤ 10 | 15 |

## Observabilidad en el código
- Logger estructurado (`pino`) con contexto (requestId, operación, IDs de dominio, duración, code). Nunca `console.log` en código de la API.
- Duraciones con `performance.now()`.
- Comentarios solo para el porqué (restricciones, trade-offs, la RN que se aplica), en español.

## Antipatrones
`any` o `as` para callar al compilador · `as Tipo` sobre JSON externo · `enum` y `namespace` con runtime · parameter properties · `interface` y `type` mezclados sin regla · strings libres donde va una unión · IDs intercambiables sin branding · `switch` sin `never` · `reduce` con spread del acumulador · `find`/`includes` dentro de loops · `shift()` en colas · `filter().length > 0` · `JSON.parse(JSON.stringify())` para clonar · micro-optimizar sin medir · archivos de más de 1000 líneas o funciones de 200 · más de 3 niveles de anidamiento · booleanos posicionales · clases con solo `static` · herencia para reutilizar código · patrones con una sola implementación · contenedores de DI · ciclos de imports · barrels globales · servicios que importan Drizzle · `catch` vacío o que pierde `cause` · loguear el mismo error en cada capa · excepciones para control de flujo frecuente · `forEach(async)` · promesas flotantes · `Promise.all` sobre miles de elementos · `fetch` sin timeout · CPU pesada en el event loop · floats para dinero · `console.log` · secretos en código o logs.

## Definition of Done
**Tipos**
- Compila con el tsconfig del proyecto. Cero `any`; los `as` están localizados y justificados.
- Uniones discriminadas con `never`, branded types en IDs y `satisfies` en tablas.
- Datos externos validados con Zod en el borde.

**Diseño**
- Capas de AGENTS.md respetadas, sin ciclos y sin código muerto.
- Clases solo donde protegen invariantes o ciclos de vida.
- Ninguna abstracción sin motivo concreto.

**Errores**
- Errores de dominio con `code`, `cause` preservada y log único en el middleware.
- Recursos liberados con `using` o `finally`.

**Eficiencia**
- Sin O(n²) evitable.
- Async sin secuencialidad accidental, con concurrencia acotada y timeouts.

**Calidad**
- `npm test`, `npm run lint` y `npm run typecheck` en verde.
- Tests de reglas puras sin mocks, con nombres que citan la RN.
