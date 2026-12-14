# Contrato, CI, deploy y crecimiento

## Contrato entre la API y la web
```
packages/shared (esquemas Zod de requests y responses)
   │ la API los usa para validar y para generar el contrato
   │ la web los usa para tipar sus llamadas y validar formularios
   ▼
apps/api → OpenAPI 3.1 en /api/docs (@asteasolutions/zod-to-openapi), para documentar y probar
apps/web → cliente propio sobre fetch, tipado con los mismos esquemas (ADR 0011)
```
- Una sola fuente de tipos: los esquemas de `shared`.
  - El formulario valida con el mismo esquema (React Hook Form + Zod).
  - Las llamadas HTTP toman de ahí los tipos del request y de la respuesta.

  No hay paso de generación ni chequeo de drift. Lo que nunca se hace es copiar a mano un tipo de la API en la web.
- Consecuencia del ADR 0011: todo request y response de la API se define en `packages/shared`, no solo dentro del módulo.
- Un cambio incompatible del contrato (un campo que se quita, un tipo que cambia) va en un solo PR que toca la API, `shared` y la web a la vez. Versionado y deprecación: `api-engineering`.

## CI
- Con dos apps y una librería, el CI corre **todo** en cada PR: `npm ci`, `agents:check`, typecheck, lint, test y build. Calcular "lo afectado" todavía no se justifica.
- El workflow lo diseña `cicd-github-actions`, y su esqueleto está en `js-project-configuration`. Crear o cambiar workflows requiere confirmación.
- Un cambio en `package-lock.json`, `tsconfig.base.json`, `.nvmrc` o `packages/shared` afecta a las dos apps. Un PR así se prueba en las dos, y también en la vista previa de Vercel.

## Deploy independiente
- Cada app se despliega y se revierte sola: la API en Render y la web en Vercel (ADR 0005).
- Las dos plataformas instalan desde la raíz (`npm ci`) y compilan solo su workspace: `npm run build -w apps/api` en Render, root directory `apps/web` en Vercel. Verificá en cada panel que el build incluya `packages/shared`.
- Para que un cambio de la web no redespliegue la API, Render tiene filtros de build por ruta y Vercel tiene un "Ignored Build Step". Configurarlos es tocar el despliegue: proponelo. Si se configuran, un cambio en `packages/` o en `package-lock.json` tiene que disparar las dos.
- Si un cambio necesita la API y la web nuevas a la vez, primero va la API, compatible con la web anterior (expand/contract).

## Cuándo sumar un orquestador
Turborepo (o Nx) suma caché de tareas y la opción de correr "solo lo afectado". Tiene sentido cuando se cumple más de una de estas condiciones:
- el CI tarda más de unos 10 minutos y crece con cada paquete;
- hay varios paquetes en `packages/` con builds encadenados;
- se repiten errores por correr las tareas en el orden equivocado.

Hoy no se cumple ninguna. Cambiar de gestor (pnpm) o sumar una herramienta es un ADR nuevo y cambia dependencias, así que requiere confirmación. Si se suma, las tareas con efectos externos (deploy, migraciones, tests contra la base) no se cachean nunca.

## Antipatrones
- Imports entre apps.
- Deep imports a `shared/src`.
- `shared` como cajón de utils, o importando Express, Drizzle, React o el DOM.
- Dependencias instaladas sin `-w`, y dependencias fantasma por hoisting.
- `workspace:*` en un `package.json` de npm.
- Dos versiones de Zod.
- Tipos de la API copiados a mano en la web, o esquemas de request y response definidos solo dentro del módulo de la API.
- Un `.env` en la raíz para todas las apps.
- Desplegar las dos apps por cualquier cambio sin necesidad.
- Sumar un orquestador sin un problema medido.
- Migraciones disparadas desde el build de cada app.

## Definition of Done
- Ningún import entre apps. `shared` no depende de Node, del DOM ni de frameworks, y solo se importa lo declarado en `exports`.
- Cada dependencia está en su workspace, con versión exacta y confirmada; `npm ls zod` no muestra duplicados.
- `shared` se compila y se consume como lo fijó el ADR 0012 después de su prueba en la Fase 1.
- Todo request y response está definido en `packages/shared`, y la web lo usa sin copias (ADR 0011).
- `npm ci && npm run build` pasa desde un clon limpio, y cada app se despliega sola.
- Si cambió la estructura, el ADR y `docs/sad.md` están actualizados.
