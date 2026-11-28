# 1. Monorepo en TypeScript con workspaces de npm

Fecha: 2026-11-27
Estado: Aceptada

## Contexto
Cuatro personas trabajan a la vez en front y back durante 3 semanas. Front y back comparten esquemas de validación y tipos, y el equipo trabaja en JavaScript.

## Opciones consideradas
1. Monorepo con workspaces de npm (`apps/api`, `apps/web`, `packages/shared`)
2. Monorepo con pnpm o Turborepo
3. Dos repositorios separados

## Decisión
Un monorepo con workspaces de npm, TypeScript estricto en todo el stack y Node 26 LTS.

## Motivos
- Los esquemas Zod de `packages/shared` validan igual en el formulario y en la API.
- npm ya viene con Node: una herramienta menos que instalar y aprender.
- Un solo PR puede cambiar contrato, back y front juntos.

## Consecuencias
- (+) Un solo `package-lock.json` y un solo CI.
- (+) Los tipos de la API se comparten sin publicar paquetes.
- (−) Las instalaciones de un workspace afectan el lockfile de todos: hay que instalar con `-w`.
