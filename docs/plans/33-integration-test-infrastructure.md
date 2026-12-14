# Plan: infraestructura de tests de integración

Fecha: 2026-12-03 · Issue: #33 (spec #14) · Rama: `test/33-infraestructura-tests-integracion` · Estado: Implementado; en revisión

## Contexto

Los tests de la API todavía usan `node:test`. El ticket deja suites unitarias y de integración reutilizables, con PostgreSQL real, migraciones aplicadas y fixtures directos. La imagen del contenedor será la misma que el entorno local (`docker/db`: PostgreSQL 17, PostGIS y pgvector). La rama parte del `develop` actualizado, que ya incluye #30, #31 y #32.

## Alcance

- Configurar Vitest con proyectos `unit` e `integration`; migrar a Vitest los tests existentes de `apps/api` y usar Supertest para probar `createApp()` sin abrir un puerto.
- Ejecutar la suite de integración contra un contenedor construido desde `docker/db/Dockerfile`, con usuario y base exclusivos de test. No leer `.env`, no conectar a la base de desarrollo y no correr el seed.
- Orden de arranque: construir/iniciar contenedor → esperar PostgreSQL listo → conectar el pool → aplicar migraciones una vez → ejecutar suites → cerrar pools y contenedor.
- Limpiar tablas con `TRUNCATE ... RESTART IDENTITY CASCADE` entre tests. Las pruebas de integración corren serializadas sobre una única base compartida; la suite no habilita paralelismo entre archivos.
- Agregar fixtures de inserción directa y tipada para `User`, `Merchant`, `MerchantMember`, `MenuItem`, `Visit` y `Stamp`. Solo crean filas válidas; no implementan lógica de módulos ni reglas de autorización.
- Agregar reloj de prueba inyectable para fechas deterministas.
- Agregar `createTestSession` como utilidad exclusiva de pruebas: genera un access token de vida corta firmado con una clave de test y configuración aislada. No se modifican módulos, configuración ni firma de tokens de producción del #39; el helper queda preparado para alinear sus claims cuando ese ticket implemente el verificador.
- Incluir un test HTTP de ejemplo con Supertest contra `GET /api/health/ready`, cuya consulta llega al PostgreSQL real; agregar también un test de persistencia para que duplicar la visita de un mismo cliente y comercio en una fecha de negocio viole RN-02 (`uq_visits_customer_merchant_business_date`). Este test valida la restricción existente y no agrega un endpoint ni servicio de producto.
- Documentar instalación de Docker, ejecución local, comportamiento del contenedor efímero y diagnóstico de fallas en `apps/api/README.md`.

## Dependencias

Agregar a `apps/api` versiones exactas de `vitest`, `vite` (peer requerido por Vitest), `supertest`, `testcontainers`, `@testcontainers/postgresql` y `@types/supertest`, tomadas de `docs/stack.md` y verificadas según la política de versiones al instalarlas.

## Archivos previstos

- `apps/api/vitest.config.ts` y los tests actuales `apps/api/src/*.test.ts`.
- `apps/api/test/integration/` para setup global, fixtures, reloj, sesión y caso de ejemplo.
- `apps/api/package.json`, `package-lock.json`, `apps/api/README.md`, este plan, el plan de fundación y `CHANGELOG.md`.

No se modifican Docker, CI, migraciones, `.env`, ni archivos del #39.

## Verificación

- `npm test`: tests de scripts, suites unitarias y suite de integración con Docker.
- `npm run lint`, `npm run typecheck` y `npm run build`.
- Confirmar que las migraciones se ejecutan una sola vez por corrida, que la limpieza no alcanza otros entornos y que los tests se serializan sobre la base efímera.

## Estado

- [x] Confirmado el issue #33 y los límites de responsabilidad frente al #39.
- [x] Creada la rama desde el `develop` actualizado.
- [x] Dependencias aprobadas e instaladas.
- [x] Configuración, fixtures y tests implementados.
- [x] Verificación y documentación.

Al terminar esta fase, detenerse para revisión. Commit, push y PR requieren confirmación por separado.
