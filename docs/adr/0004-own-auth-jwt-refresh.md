# 4. Autenticación propia con JWT y refresh token rotativo

Fecha: 2026-11-27
Estado: Aceptada

## Contexto
Login con email y contraseña, nivel de seguridad senior y una API en un dominio distinto al del front.

## Opciones consideradas
1. Autenticación propia: argon2id, JWT corto y refresh token rotativo en cookie
2. Supabase Auth
3. Sesiones con cookie en servidor

## Decisión
Autenticación propia: contraseñas con argon2id, access token JWT de 15 min en memoria del front y refresh token opaco en cookie `HttpOnly; Secure; SameSite=Strict`, rotado en cada uso y guardado hasheado.

## Motivos
- Es parte de lo que el proyecto quiere demostrar.
- La rotación con detección de reutilización revoca la sesión si roban un refresh token.
- Al reescribir `/api/*` desde Vercel, la cookie es del propio sitio y `SameSite=Strict` corta el CSRF.

## Consecuencias
- (+) Control total sobre roles, permisos y sesiones.
- (−) Hay que implementar verificación de email y recuperación de contraseña.

> **Nota (#301, ADR 0014):** junto con la cookie de refresh, la API emite una cookie indicadora sin secretos (`__Host-cartio-session`) para que `proxy.ts` redirija al login las pantallas con sesión. No cambia nada de lo decidido acá: el refresh sigue con `Path=/api/v1/auth` y `SameSite=Strict`, y el servidor de Next sigue sin ver ningún token.
