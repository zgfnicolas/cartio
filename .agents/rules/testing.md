---
trigger: glob
globs: "apps/**/*.test.ts, apps/**/*.test.tsx, packages/**/*.test.ts"
description: "Convenciones de tests: Vitest, Supertest, Testcontainers y nombres que citan las reglas de negocio."
---

# Tests (Vitest)

- Idioma (ADR 0009): archivos, helpers y fixtures en inglés; los títulos de `describe` e `it` en español rioplatense, porque documentan la regla.
- El test vive al lado del archivo que prueba, con el mismo nombre + `.test.ts`: `stamps.service.test.ts`, `stamps.routes.test.ts`.
- Los tests de reglas citan el ID en el nombre: `rn02 rechaza la segunda visita del día`.
- Servicios: repositorio falso y reloj controlado (`vi.useFakeTimers()` o un `clock` inyectado); un caso por regla de negocio. Sin base ni HTTP.
- Integración: Supertest contra `createApp` y un PostgreSQL real con Testcontainers. Nunca se mockea Drizzle para probar restricciones de la base.
- Cada endpoint cubre el caso feliz, un 401 sin token, un 403 o 404 con otro usuario o comercio (docs/roles.md) y un 400 de validación; los errores se verifican como `application/problem+json`.
- Las reglas que dependen de la concurrencia (RN-02, RN-03, RN-07 un pendiente por comercio y entrega atómica, RN-09, RN-11, RN-25 contra una entrega y RN-31) llevan un test con pedidos simultáneos (`Promise.all`) que verifica un solo efecto.
- Todo `await` se espera: un test que no espera la promesa pasa aunque la aserción falle después.
- Sin datos de producción ni secretos reales en fixtures; fechas relativas al reloj del test, con la zona de `BUSINESS_TZ` cuando importa el día (RN-40).
