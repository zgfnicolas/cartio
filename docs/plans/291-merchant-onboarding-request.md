# Plan #291: formulario de solicitud para sumar un comercio

Ticket #291. Rama `feat/291-solicitud-sumar-comercio` desde `develop`. PR hacia `develop` con `Closes #291` y `Refs: RNF-08, RNF-09`.

## Decisiones

- **Opción pragmática sin tablas ni migraciones:** no se crean tablas ni se toca la base de datos. La solicitud se valida, se envía por correo al equipo administrador para que cargue el comercio manualmente desde `/admin/comercios/nuevo` (HU-20) y no persiste datos personales en la API ni en logs (`RNF-09`).
- **Configuración de destinatario en la API:** variable `ADMIN_CONTACT_EMAIL` validada en `apps/api/src/config/env.ts` (opcional para arrancar; si falta al recibir una solicitud, responde `503 onboarding_unavailable`).
- **Endpoint público con defensa contra abuso:** `POST /api/v1/merchants/onboarding-requests` validado con `merchantOnboardingRequestSchema` (`z.strictObject`), límite de `3` envíos por hora por IP (`RNF-08`), escape HTML explícito mediante `renderMail` (`apps/api/src/lib/mail/templates.ts`), envío asíncrono con `mailer.sendInBackground` y respuesta `202 Accepted`.
- **Pantalla `/sumar-comercio` y puntos de entrada:** formulario en `apps/web/app/sumar-comercio/page.tsx` sin barras de navegación ni footer duplicado (`routesWithoutNavigation`), con prellenado de nombre y email si el Usuario ya tiene sesión iniciada (salvo `admin`, `RN-27`), enlaces `"¿Tenés un comercio? Sumalo a Cartio"` en `/ingresar` y `/registrarse`, `"Sumá tu comercio"` en el pie común (`AppFooter`) y enlace a `/terminos-y-privacidad` en su pie; mensaje claro tras enviar sin perder foco ni accesibilidad.

## Fases

1. **Contrato compartido (`packages/shared`) (hecha).** `merchantOnboardingRequestSchema`, `merchantOnboardingResponseSchema` y sus tipos en `packages/shared/src/merchant-onboarding.ts`, reexport en `index.ts` y tests unitarios en `merchant-onboarding.test.ts`.
2. **API (`apps/api`) (hecha).** `ADMIN_CONTACT_EMAIL` en `env.ts`, `.env.example` y `env.test.ts`; plantilla `merchant_onboarding_request` con escape HTML en `templates.ts` y `templates.test.ts`; cupo por IP (`3` por hora) en `auth-rate-limits.ts`; endpoint `POST /api/v1/merchants/onboarding-requests` + controlador/servicio + `server.ts` + `openapi.ts` y tests unitarios/HTTP sin Docker.
3. **Web (`apps/web`) (hecha).** Ruta `routes.merchantOnboarding = '/sumar-comercio'`, códigos de error en `error-messages.ts`, `AppShell` (`routesWithoutNavigation`), enlaces en `/ingresar`, `/registrarse` y footer, pantalla `/sumar-comercio` con prellenado si hay sesión, estados accesible (`axe-core`) y tests con MSW.
4. **Cierre (hecha).** Actualizar `docs/prd.md`, `docs/screens.md`, `docs/design.md`, `docs/roles.md`, `docs/sad.md`, `docs/deployment.md`, `CHANGELOG.md` y `terminos-y-privacidad/page.tsx`, correr verificaciones completas y `/evaluate` antes de commit, push y PR.

## Fuera de alcance

- Autoregistro automático de comercios ni persistencia en base de datos de solicitudes pendientes.
