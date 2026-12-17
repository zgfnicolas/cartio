# Plan #290: acceso rápido de demo por rol en un clic

Ticket #290. Rama `feat/290-acceso-demo-por-rol` desde `develop`. PR hacia `develop` con `Closes #290` y `Refs: RNF-08, RN-27`.

## Decisiones

- **Apagado por defecto en ambos extremos:**
  - API: `DEMO_MODE` en `env.ts` (`boolean`, `false` por defecto). Si no es `true`, `POST /api/v1/auth/demo-login` responde `404`.
  - Web: `NEXT_PUBLIC_DEMO_MODE` (`true` o ausente/`false`, apagado por defecto). Oculta el acceso en `/ingresar`, el footer y bloquea `/demo` si está apagado.
- **Lista cerrada de cuentas `.invalid` en el servidor:** el endpoint recibe `{ role: 'customer' | 'staff' | 'owner' | 'admin' }` y resuelve únicamente las 4 cuentas fijas del seed (`ana@cartio-demo.invalid`, `bruno@cartio-demo.invalid`, `carla@cartio-demo.invalid`, `admin@cartio-demo.invalid`). Nunca acepta emails arbitrarios ni expone contraseñas al frontend.
- **Sesión real con rate limit:** emite el mismo JWT de acceso + refresh cookie HttpOnly mediante `auth-sessions.service.ts`, con rate limit por IP.
- **Redirección por rol al entrar:** Cliente → `/`, Dueño → `/panel`, Empleado → `/caja`, Admin → `/admin/comercios`.

## Fases

1. **Contrato compartido (`packages/shared`) (hecha).** `DEMO_ROLES`, `demoRoleSchema`, `demoLoginRequestSchema` en `packages/shared/src/auth.ts`, reexport en `index.ts` y tests en `auth.test.ts`.
2. **API (`apps/api`) (hecha).** `DEMO_MODE` en `env.ts`, `.env.example` y `env.test.ts`; `POST /api/v1/auth/demo-login` en `auth` (404 si `DEMO_MODE=false`, mapeo fijo a los 4 emails del seed, sesión real, rate limit y tests unitarios/HTTP).
3. **Web (`apps/web`) (hecha).** `NEXT_PUBLIC_DEMO_MODE` en configuración de entorno, ruta `/demo` con tarjetas por rol (`Cliente`, `Dueño`, `Empleado`, `Admin`), enlace `"Probar demo"` en `/ingresar` y footer solo cuando el flag está activo, y tests de comportamiento + `axe-core`.
4. **Cierre (hecha).** Actualizar `docs/screens.md`, `docs/sad.md`, `docs/deployment.md` y `CHANGELOG.md`, verificar todos los workspaces y correr `/evaluate` antes de commit, push y PR.

## Fuera de alcance

- Formulario `"Sumar mi comercio"` (va en el ticket #291).
- Login sin contraseña fuera de `DEMO_MODE=true` o fuera de las 4 cuentas del seed `.invalid`.
