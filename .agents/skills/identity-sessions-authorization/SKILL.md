---
name: identity-sessions-authorization
description: Autenticación, sesiones y autorización de Cartio (ADR 0004) — argon2id y política de contraseñas NIST 800-63B-4, login sin enumeración y con rate limit, access token JWT de 15 min firmado y verificado con jose (alg, iss, aud, exp), refresh token opaco en cookie HttpOnly/Secure/SameSite=Strict rotado en cada uso, hasheado en la tabla `sessions` y con detección de reutilización que revoca todas las sesiones, logout y revocación, verificación de email y recuperación de contraseña con tokens de un solo uso, CSRF, roles globales y por comercio (requireAuth, requireRole, requireMembership), autorización por objeto con 404 y tests de abuso. Usala siempre que toques el módulo auth, tokens, cookies, contraseñas, permisos, roles, membresías o cualquier "quién puede hacer qué", aunque el pedido solo diga "login", "401", "403" o "el usuario no debería ver esto".
---

# Identidad, sesiones y autorización

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `docs/adr/0004-own-auth-jwt-refresh.md`, `docs/roles.md`, `docs/business_rules.md` o `docs/data_model.md`, mandan esos. Un cambio en roles o permisos actualiza `docs/roles.md` en el mismo cambio.

**Prioridades:** seguridad → correctitud → menor privilegio → revocabilidad → auditabilidad → UX → rendimiento.

## 0. La arquitectura decidida (ADR 0004)
```
login (email + contraseña, argon2id)
  ├─ access token JWT, 15 min → en MEMORY del front (nunca localStorage) → Authorization: Bearer
  └─ refresh token opaco (256 bits) → cookie HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth
                                    → en la base solo su hash (table sessions), con expiration y revocación
POST /auth/refresh → rota: invalid el refresh used y emite uno new + un access new
reutilización de un refresh already used → se revocan TODAS las sessions del user
```
Por qué funciona: Vercel reescribe `/api/*` a Render, así que la cookie es del mismo sitio y `SameSite=Strict` corta el CSRF. El access token vive poco y en memoria, así que un XSS no lo puede robar de un storage persistente. La rotación con detección de reutilización revoca la sesión si alguien roba un refresh.

## 1. Reglas duras
- Autenticación y autorización en el servidor, en cada request. La UI solo refleja permisos.
- Rutas privadas por defecto. Las públicas se declaran, y un test verifica que el resto exige token.
- Contraseñas con argon2id async; política NIST 800-63B-4; chequeo de contraseñas filtradas.
- JWT verificado con algoritmos en allowlist, `iss`, `aud` y `exp`. Nunca se toma el `alg` del token.
- El refresh token es aleatorio (CSPRNG, ≥ 256 bits), se guarda solo su hash SHA-256, es de un solo uso y su familia tiene una vida absoluta (`REFRESH_TOKEN_TTL_DAYS`).
- Ningún token en `localStorage`, `sessionStorage`, logs ni URLs.
- Login, registro y recuperación responden igual exista o no el email (sin enumeración), con rate limit por cuenta y por IP.
- Cambiar o resetear la contraseña revoca todas las sesiones.
- Autorización por operación (`requireAuth`, `requireRole`, `requireMembership`) **y** por objeto, en la consulta. Lo de otro usuario o comercio → 404.
- Los roles por comercio (dueño, empleado) se consultan en cada pedido, no viajan en el token: quitar a un empleado tiene efecto inmediato (`docs/roles.md`).
- Fail closed: si la base no responde al verificar una sesión o una membresía, se niega.
- RN-22: con el email sin verificar se puede navegar, pero no sumar sellos ni reseñar.

## 2. Referencias
| Archivo | Cuándo |
|---|---|
| [references/passwords-and-login.md](references/passwords-and-login.md) | Política de contraseñas, argon2id, contraseñas filtradas, login sin enumeración, rate limit |
| [references/tokens-and-sessions.md](references/tokens-and-sessions.md) | Emitir y verificar el JWT, cookie del refresh, rotación con detección de reutilización, logout, CSRF, el front |
| [references/authorization.md](references/authorization.md) | Políticas, roles globales y por comercio, autorización por objeto, listados filtrados, privado por defecto |
| [references/account-lifecycle-and-tests.md](references/account-lifecycle-and-tests.md) | Verificación de email, recuperación y cambio de contraseña, eventos de seguridad, tests de abuso, antipatrones, Definition of Done |
| [references/future.md](references/future.md) | Solo si se decide agregar MFA, passkeys o login con Google (OIDC): requiere un ADR nuevo |

Skills relacionadas: `express-backend-engineering` (dónde van los middlewares), `api-engineering` (OWASP API), `node-backend-engineering` (async y CPU de argon2).
