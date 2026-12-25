# Plan #368 · Sacar al admin del acceso rápido de demo

## Problema
Con `DEMO_MODE=true`, cualquiera entraba como admin sin contraseña: podía desactivar o transferir comercios, ocultar reseñas y disparar mails de bienvenida (RN-20) a cualquier dirección.

## Decisiones
- `DEMO_ROLES` queda en `customer`, `staff` y `owner`: `admin` es un 400 de validación.
- El servicio exige siempre rol global `customer` (RN-27), aunque alguien volviera a agregar el rol al esquema.
- `/demo` explica que el panel de administración se prueba ingresando con contraseña.

## Fases
Una sola: esquema compartido, servicio, pantalla, tests y documentación.

## Entrega
Sale como hotfix `v0.2.0-beta.8` (rama desde `main`, PR a `main` y después de `main` a `develop`), porque la demo pública está expuesta.

## Después del despliegue
Las sesiones de admin que la demo ya emitió siguen vivas hasta vencer (`REFRESH_TOKEN_TTL_DAYS`, 7 días). En cada base que tuvo `DEMO_MODE=true`, una persona corre una de estas dos opciones:
- **Volver a correr el seed** (recomendada): cierra las sesiones y deshace lo tocado como admin. Borra todo lo cargado a mano y no se puede revertir sin backup.
- **Revocar solo las sesiones de admin**, si hay datos que conservar. No deshace los cambios; hay que revisarlos aparte.
  ```sql
  UPDATE sessions SET revoked_at = now()
  FROM users
  WHERE sessions.user_id = users.id AND users.role = 'admin' AND sessions.revoked_at IS NULL;
  ```

## Verificación
Lint de lo cambiado, typecheck de `api`, `web` y `shared`, tests del shared, de auth y de la web afectados.

## Fuera de alcance
Admin de solo lectura en modo demo, y límites al alta de comercios del admin con contraseña.
