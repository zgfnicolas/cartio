# Plan #301: proteger las rutas con sesión en el servidor

Ticket #301 (spec #298, fase 3 de `docs/plans/2026-12-19_course-feedback.md`). Rama `feat/301-proteccion-de-rutas-en-servidor` desde `develop`. PR hacia `develop` con `Closes #301`.

## Decisiones

- **Cookie indicadora, no el refresh:** la cookie de refresh tiene `Path=/api/v1/auth` y el servidor de Next nunca la ve. En lugar de pasarla a `Path=/` (expondría el token en cada pedido de página y rompería el ADR 0004), la API emite `__Host-cartio-session=1` (`HttpOnly; Secure; SameSite=Lax; Path=/`, misma duración que la sesión, sin secretos). Detalle en el ADR 0014.
- **Chequeo optimista:** `proxy.ts` solo mira si la cookie existe. `RequireSession` y la API siguen decidiendo.
- **Archivo puro para las rutas:** `apps/web/src/lib/auth/route-protection.ts` no importa nada, así `proxy.ts` no arrastra `@cartio/shared`. `routes.ts` reexporta `loginPath`.

## Fases

1. **API (hecha).** `auth-cookie.ts` (`SESSION_INDICATOR_COOKIE_NAME`, `setSessionIndicatorCookie`, `clearSessionIndicatorCookie`, `clearSessionCookies`); `sendSession` la emite en login, demo-login y refresh; logout, baja, reset de contraseña, verificación de email y refresh con `401` la borran; `openapi.ts` lo documenta. Tests en `auth-session-indicator.test.ts`.
2. **Web (hecha).** `route-protection.ts` (`protectedPathPrefixes`, `isProtectedPath`, `loginPath`, `sessionIndicatorCookieName`), redirect en `proxy.ts` con CSP y `Cache-Control: no-store`, tests en `proxy.test.ts` y `route-protection.test.ts` (este recorre `app/` y falla si una pantalla con `RequireSession` queda sin cubrir).
3. **Documentación (hecha).** ADR 0014, notas en los ADR 0004 y 0013, `docs/sad.md`, `apps/web/README.md` y `CHANGELOG.md`.
4. **Reglas de los agentes (pendiente, con permiso).** `.agents/rules/web.md` dice "no se protegen rutas en el servidor ni con `proxy.ts`": editarlo y correr `npm run agents:sync`. Es configuración de los agentes.
5. **Cierre (pendiente).** `npm run lint:changed`, `npm run typecheck`, `npm run build`, tests de `apps/api` y `apps/web`, `/evaluate`, y probar en `cartio-dev.vercel.app` que la cookie atraviesa el rewrite de Vercel.

## Despliegue

Primero la API (Render) y después la web (Vercel). Con el orden inverso, nadie con sesión entraría a las rutas privadas hasta volver a ingresar.

## Fuera de alcance

- Validar la sesión en el servidor de Next (exigiría que tenga el token, ADR 0004).
- Proteger por rol en `proxy.ts`: lo hacen `RequireSession`/los layouts y la API.
