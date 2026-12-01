# 11. Cliente de la web tipado con los esquemas de packages/shared

Fecha: 2026-11-28
Estado: Aceptada

## Contexto
La arquitectura pedía que la web generara sus tipos desde el OpenAPI de la API con `openapi-typescript` y llamara con `openapi-fetch`. La revisión de versiones (`docs/stack.md`) mostró dos problemas:
- los dos paquetes casi no publican desde febrero de 2026;
- `openapi-typescript` declara compatibilidad solo con TypeScript 5, mientras el proyecto usa TypeScript 6.

Los esquemas Zod de los requests y responses ya viven en `packages/shared`, que la web y la API comparten.

## Opciones consideradas
1. Mantener `openapi-typescript` + `openapi-fetch` con un `overrides` de TypeScript.
2. Bajar a TypeScript 5.9, que ya no recibe parches.
3. Tipar el cliente de la web directamente con los esquemas de `packages/shared`.

## Decisión
La web tipa sus llamadas con los esquemas Zod de `packages/shared`: un cliente propio y chico sobre `fetch`. Toma los tipos de request y response de los esquemas, renueva la sesión ante un 401 y trata los errores RFC 9457. La API sigue publicando el contrato OpenAPI 3.1 en `/api/docs`, generado desde los mismos esquemas con `@asteasolutions/zod-to-openapi`. Nota del 2026-12-01 (#113): se publica solo el JSON, sin visor; el motivo está en docs/stack.md › Resuelto sin dependencia.

## Motivos
- Se eliminan dos dependencias casi sin mantenimiento y el choque con TypeScript 6.
- En un monorepo los tipos ya están del mismo lado: no hay un paso de generación que pueda quedar desactualizado.
- El OpenAPI sigue existiendo para documentar y probar la API.

## Consecuencias
- (+) Una sola fuente de tipos, sin generación ni chequeo de drift en el CI.
- (+) La validación del formulario y la de la API usan el mismo esquema.
- (−) Todo request y response de la API tiene que estar definido en `packages/shared`, no solo en el módulo.
- (−) Un cliente externo que no sea la web tiene que usar el OpenAPI publicado.
- Reemplaza la parte de `docs/sad.md` que pedía `openapi-typescript`.
