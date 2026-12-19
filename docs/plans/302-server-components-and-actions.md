# Plan #302: listados desde Server Components y Server Action en `/sumar-comercio`

Ticket #302 (spec #298, fase 4 de `docs/plans/2026-12-19_course-feedback.md`). Rama `feat/302-listados-en-servidor`, apilada sobre `feat/301-proteccion-de-rutas-en-servidor`. PR hacia `develop` con `Closes #302`, después de mergear #301.

## Decisiones

- **Prefetch con hidratación, no tarjetas puras de servidor:** un Server Component pide la primera carga y la pasa a TanStack Query con `HydrationBoundary`. Filtros, scroll infinito, favoritos, "Cerca tuyo" y el mapa siguen en el navegador. Los hooks no cambian: los datos hidratados se revalidan al montar.
- **Respaldo (ADR 0013, RNF-10):** `serverApiGet` tiene 2 s de tope y nunca lanza. Si falla, no se hidrata nada y la pantalla se comporta como antes.
- **Claves puras:** `merchantKeys` y `merchantProfileKeys` salen a módulos sin `'use client'` (`merchant-keys.ts`, `profile-keys.ts`); los hooks las reexportan.
- **Un Server Action:** solo el formulario público `/sumar-comercio`. Login, registro y pantallas con sesión quedan fuera (ADR 0004).
- **IP del cliente:** el Server Action reenvía `X-Forwarded-For` a la API para que el límite de 3 por hora no vea la IP de Vercel.

## Fases

1. **Cliente de servidor (hecha).** `src/lib/api/server-api.ts` (`serverApiGet`, `serverApiPost`) y `server-api.test.ts`.
2. **Datos en el servidor (hecha).** `prefetch-merchants.ts`, `prefetch-merchant-profile.ts`, `MerchantsPrefetch`, `MerchantProfilePrefetch`, `app/page.tsx` y `app/comercios/[slug]/page.tsx`, con sus tests. `server-api.guard.test.ts` verifica que ningún `'use client'` importe módulos de servidor.
3. **Server Action (hecha).** `app/sumar-comercio/actions.ts`, `src/lib/onboarding/{field-messages,onboarding-state}.ts`, `MerchantOnboardingScreen` con `useActionState` (la acción llega por prop), `next.config.ts` con `bodySizeLimit: '20kb'`.
4. **Documentación (hecha).** ADR 0014 (sección nueva), notas en el ADR 0013, `docs/sad.md`, `apps/web/README.md` y `CHANGELOG.md`.
5. **Reglas de los agentes (pendiente, con permiso).** `.agents/rules/web.md` dice "Sin Server Actions", "El servidor de Next no pide datos" y "no se protegen rutas en el servidor": editarlo y correr `npm run agents:sync`.
6. **Cierre (pendiente).** `/evaluate` y las pruebas en `cartio-dev.vercel.app`.

## Aceptación en `cartio-dev` (después de #301)

- Con la API despierta, `curl` a `/` y a `/comercios/<slug>` trae los nombres en el HTML.
- Con la API dormida el primer render no se rompe: esqueleto y después los datos del navegador.
- `/sumar-comercio` funciona con y sin JavaScript.
- **Límite por IP:** el 4.º envío desde un dispositivo da "Hiciste demasiados intentos" y un envío desde otro dispositivo (el celular con datos) pasa. Si no se comporta así, el envío vuelve a la mutación del navegador y el Server Action queda solo para validar.

## Fuera de alcance

- Renderizar con sesión en el servidor (la landing de visitantes sigue en el cliente).
- Un 404 HTTP real para un slug inexistente: con `Suspense` el estado puede ser 200 con la pantalla de "no encontrado" (sigue `noindex`).
