---
name: monorepo-architecture
description: Arquitectura del monorepo de Cartio con npm workspaces (ADR 0001) — apps/api y apps/web desplegables por separado, packages/shared como única librería con API pública por exports, dependencias declaradas en el workspace que las usa (-w), ningún import entre apps ni deep imports, dependencias fantasma por hoisting, cómo se compila y consume shared (ADR 0012, aceptado: tsc -b con referencias de proyecto y condición "@cartio/source"), esquemas de packages/shared como única fuente de tipos de la API y la web (ADR 0011) y OpenAPI generado desde Zod para documentar, una sola versión de las dependencias compartidas, CI que corre todo, deploy independiente en Render y Vercel, y las señales para sumar un orquestador como Turborepo. Usala siempre que crees o muevas un paquete, dos apps compartan código, agregues algo a packages/shared, aparezca un import entre workspaces, un "funciona en local pero no en Render/Vercel", o se discuta Turborepo, Nx, pnpm o separar repos, aunque el pedido solo diga "¿dónde pongo esto?", "compartir tipos" o "el monorepo".
---

# Monorepo de Cartio

Adaptada a Cartio. Mandan `AGENTS.md`, `CONTRIBUTING.md` (política de versiones), los ADR 0001 y 0005 y el plan activo en `docs/plans/`.

**Principio rector:** compartí código y tooling, no acoplamiento. Un cambio en la web no tiene que obligar a redesplegar la API, y viceversa.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Nivel | Solo npm workspaces, sin orquestador (ADR 0001). Un solo `package-lock.json` |
| Desplegables | `apps/api` (Render) y `apps/web` (Vercel), cada uno por su lado (ADR 0005) |
| Librería | `packages/shared`: esquemas Zod y tipos que usan la API y la web |
| Contrato | Esquemas Zod de requests y responses en `packages/shared`; la web los usa para tipar su cliente sobre `fetch` y la API para validar y generar el OpenAPI 3.1 (ADR 0011) |
| Scripts | Cada workspace expone sus scripts. En la raíz, `build`, `test` y `typecheck` corren con `scripts/run-workspaces.mjs` (fallan si ningún workspace define el script); `lint` corre ESLint y Prettier sobre todo el repo |

## 1. Reglas duras
- **Ningún import entre apps.** `apps/web` nunca importa de `apps/api`, ni siquiera tipos: lo compartido va a `packages/shared` o sale del contrato OpenAPI.
- **API pública de `shared`.** Se importa solo lo que declara `exports` en su `package.json`; nada de `@…/shared/src/...`.
- **`shared` no depende de las apps** ni de Express, Drizzle, React o el DOM: solo de Zod y TypeScript. Así corre igual en Node y en el navegador.
- **Cada dependencia va en el workspace que la importa** (`npm install x -w apps/api`). La raíz tiene solo el tooling del repo. Agregar o actualizar dependencias requiere confirmación (AGENTS.md › Límites).
- **Un solo lockfile e instalación congelada** (`npm ci`) en CI y en los deploys.
- Cambiar la estructura del monorepo (un paquete nuevo, un orquestador, otro gestor) es una decisión de arquitectura. Proponela con un ADR y actualizá `docs/sad.md` en el mismo cambio.

## 2. Antes de agregar algo a `packages/shared`
1. ¿Lo usan de verdad las dos apps? Si lo usa solo una, queda en esa app.
2. ¿Es un concepto (un esquema, un tipo de dominio, una constante de una regla) o un cajón de "utils"? Solo lo primero.
3. ¿Corre sin Node ni DOM? Si no, no va a `shared`.
4. ¿Es parte del contrato HTTP? Entonces el origen es el esquema Zod de `packages/shared`: la API valida y publica el OpenAPI con él, y la web tipa sus llamadas con el mismo esquema, nunca con una copia (ADR 0011).

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/workspaces-and-packages.md](references/workspaces-and-packages.md) | `package.json` de cada workspace, cómo se declara `shared`, `exports`, cómo se consume `shared` (ADR 0012), dependencias fantasma, versiones compartidas, problemas frecuentes |
| [references/contract-ci-and-growth.md](references/contract-ci-and-growth.md) | Contrato con los esquemas de shared (ADR 0011), qué corre el CI, deploy independiente en Render y Vercel, señales para sumar Turborepo, antipatrones y Definition of Done |
