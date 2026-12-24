# Reglas de dependencia verificables

Una arquitectura que solo está en un diagrama no se cumple. Cartio ya usa ESLint, así que las capas se pueden hacer cumplir **sin dependencias nuevas**, con `@typescript-eslint/no-restricted-imports` por tipo de archivo. Cambiar la configuración de ESLint afecta a todo el equipo: proponelo en un PR propio.

## ESLint por capa
```js
// eslint.config.js (extracto para apps/api)
const MOD = "apps/api/src/modules/**";
const SIN_DRIZZLE = { group: ["drizzle-orm", "drizzle-orm/*", "**/db/schema", "**/db/schema/*"], message: "Solo el repositorio usa Drizzle (AGENTS.md)." };
const NO_FOREIGN_REPOSITORY = { group: ["../*/*.repository", "../*/*.repository.ts"], message: "Otro módulo se usa por su servicio, nunca por su repositorio." };

export default [
  // …configuración existente…
  {
    files: [`${MOD}/*.routes.ts`, `${MOD}/*.controller.ts`],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", { patterns: [
        SIN_DRIZZLE,
        { group: ["./*.repository", "./*.repository.ts", "**/db", "**/db/index*"], message: "Rutas y controladores no tocan la base: llamá al servicio." },
      ] }],
    },
  },
  {
    files: [`${MOD}/*.service.ts`, `${MOD}/*.rules.ts`],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", {
        paths: [{ name: "express", message: "Los servicios no conocen req ni res." }],
        patterns: [
          { ...SIN_DRIZZLE, allowTypeImports: true },            // el tipo Tx sí se puede importar
          NO_FOREIGN_REPOSITORY,
          { group: ["./*.controller*", "./*.routes*", "../*/*.controller*", "../*/*.routes*"], message: "Las dependencias van hacia abajo." },
        ],
      }],
    },
  },
  {
    files: [`${MOD}/*.rules.ts`],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", { patterns: [
        { group: ["./*.repository*", "./*.service*", "../*/*", "**/db", "**/db/*"], message: "Las reglas puras no dependen de nada con I/O." },
      ] }],
    },
  },
  {
    files: [`${MOD}/*.repository.ts`],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", { patterns: [
        { group: ["./*.service*", "./*.controller*", "../*/*.service*"], message: "El repositorio no conoce capas de arriba." },
        { group: ["express"], message: "El repositorio no conoce HTTP." },
      ] }],
    },
  },
  {
    files: ["packages/shared/**/*.ts"],
    rules: { "@typescript-eslint/no-restricted-imports": ["error", { patterns: [{ group: ["**/apps/*"], message: "shared no conoce a las apps." }] }] },
  },
];
```
- Ajustá los globs a los alias y las rutas reales del proyecto antes de activarlas (si se usan alias como `#src/*`, agregalos a los patrones).
- Si varios bloques aplican a un archivo, la regla del último bloque pisa a la anterior: los `.rules.ts` tienen su propio bloque al final por eso.
- Corré `npm run lint` después de agregarlas: lo que rompa es una violación real o un glob mal escrito.

## Ciclos entre módulos
ESLint no detecta ciclos de forma barata. `import/no-cycle` (de `eslint-plugin-import`) o `dependency-cruiser` lo hacen, pero son dependencias nuevas: proponelas si aparece el problema. Mientras tanto, la regla es de revisión: un servicio que importa a otro que lo importa de vuelta no se acepta.

## dependency-cruiser (opcional, si se aprueba)
```js
// .dependency-cruiser.cjs (extracto)
module.exports = {
  forbidden: [
    { name: "sin-ciclos", severity: "error", from: {}, to: { circular: true } },
    { name: "repo-ajeno", severity: "error",
      from: { path: "^apps/api/src/modules/([^/]+)/" },
      to: { path: "^apps/api/src/modules/[^/]+/.+\\.repository\\.ts$", pathNot: "^apps/api/src/modules/$1/" } },
    { name: "drizzle-solo-en-repos", severity: "error",
      from: { path: "^apps/api/src/modules/", pathNot: "\\.repository\\.ts$" },
      to: { path: "node_modules/drizzle-orm" }, dependencyTypesNot: ["type-only"] },
  ],
};
```

## Lo que ninguna herramienta ve (revisión de PR)
- Lógica de negocio en controladores, rutas, middlewares o repositorios.
- Un servicio que devuelve filas de la base tal cual en vez de un DTO.
- Una transacción abierta en el controlador, o un correo o una llamada al proveedor de IA dentro de una transacción.
- Un módulo que lee tablas de otro "porque es más rápido", sin una consulta documentada como contrato.
- `shared/` o `lib/` creciendo como basurero con lógica de dominio.
- El usuario o el comercio tomados del body en vez del token.
