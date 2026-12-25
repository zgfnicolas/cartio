# Plan #368 · Sacar al admin del acceso rápido de demo

## Problema
Con `DEMO_MODE=true`, cualquiera entraba como admin sin contraseña: podía desactivar o transferir comercios, ocultar reseñas y disparar mails de bienvenida (RN-20) a cualquier dirección.

## Decisiones
- `DEMO_ROLES` queda en `customer`, `staff` y `owner`: `admin` es un 400 de validación.
- El servicio exige siempre rol global `customer` (RN-27), aunque alguien volviera a agregar el rol al esquema.
- `/demo` explica que el panel de administración se prueba ingresando con contraseña.

## Fases
Una sola: esquema compartido, servicio, pantalla, tests y documentación.

## Verificación
Lint de lo cambiado, typecheck de `api`, `web` y `shared`, tests del shared, de auth y de la web afectados.

## Fuera de alcance
Admin de solo lectura en modo demo, y límites al alta de comercios del admin con contraseña.
