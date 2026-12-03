# Plan: base transversal de la API

Fecha: 2026-12-03 · Issue: #32 (spec #14) · Rama: `feat/32-base-transversal-api` · Estado: Implementado

## Contexto

Completa la base transversal que dejó preparada el ticket #30. Cada ruta futura hereda errores RFC 9457, logs JSON con request id, protecciones HTTP, política de caché y contrato OpenAPI generado desde Zod. El apagado ordenado cierra primero HTTP y después el pool de PostgreSQL.

## Alcance

- Reemplazar `sendProblem()` como respuesta directa por `ApiError` y el único middleware `errorHandler` al final de `createApp()`.
- Mapear errores de Zod a 400, errores de body-parser a 413, errores esperados a sus status/codes estables y errores desconocidos a 500 sin filtrar detalles. Toda respuesta de error incluye `requestId`.
- Instalar `pino`, `pino-http`, `helmet` y `@asteasolutions/zod-to-openapi` en las versiones ya fijadas en `docs/stack.md`.
- Emitir `X-Request-Id`, aceptar solo ids entrantes acotados y redactar credenciales, tokens, cookies y ubicación. No serializar cuerpos ni errores sin filtrar.
- Aplicar Helmet, `Cache-Control: no-store` y límite JSON de 100 kB.
- Exponer el documento OpenAPI 3.1 en `/api/docs`, derivando los esquemas de Zod y documentando las rutas existentes.
- Al recibir `SIGTERM`, detener la admisión de conexiones, esperar el cierre HTTP y cerrar el pool con un timeout máximo.

## Fuera de alcance

- Infraestructura Vitest, Supertest, Testcontainers y fixtures: ticket #33.
- Autenticación, permisos y rutas de producto.
- Cambios en Docker, CI, despliegue o migraciones.

## Verificación

- Tests HTTP actuales: health, request id, `no-store`, OpenAPI y error 413; preservar los casos de proxy, 404 y disponibilidad.
- `npm test`, `npm run lint`, `npm run typecheck` y `npm run build`.
- Revisar que `SIGTERM` cierre el servidor y `db.$client`, sin dejar secretos ni ubicación en los logs.

## Estado

- [x] Confirmado el issue #32 y su bloqueo resuelto por PR #129 (#30), mergeado en `develop` el 2026-12-02.
- [x] Actualizada la rama propia desde `develop` por fast-forward.
- [x] Instaladas las dependencias aprobadas con versiones exactas de `docs/stack.md`.
- [x] Implementación y documentación.
- [x] Tests de API, typecheck, lint y build en verde.

Al terminar esta fase, detenerse para revisión. Commit, push y PR requieren confirmación por separado.
