# Plan: límites y anti-enumeración de la cuenta

Fecha: 2026-12-04 · Issue: #37 (spec #15) · Rama: `feat/37-limites-y-anti-enumeracion-de-cuenta` · Estado: Implementado y verificado localmente

Partimos de registro y verificación (#35) e inicio y cierre de sesión (#36) integrados en `develop`.

## Fases

1. Limitar el registro a 5 pedidos por hora por IP antes del hashing y el envío. Responder `429` con `Retry-After` al agotar el cupo. Para pedidos admitidos, conservar el mismo `202` y el mismo texto para emails nuevos y existentes.
2. Limitar el login a 5 fallos cada 15 minutos por email normalizado y por IP (RNF-08). Reservar ambos cupos antes de iniciar el trabajo y liberar la reserva cuando el resultado no sea un fallo de credenciales. Aplicar también el límite a emails inexistentes. Conservar el mismo `401` para credenciales inválidas.
3. Agregar `POST /api/v1/auth/resend-verification` con autenticación de la cuenta vigente, 3 pedidos por hora por email y 10 por IP. Generar un enlace de 24 h solo para el propio usuario sin verificar (RN-22) y encolar el mail después de responder. Mantener el `202` para usuarios ya verificados y publicar el contrato en OpenAPI.
4. Probar cuotas, reinicio de ventanas, concurrencia, reenvío y respuestas uniformes con reloj controlado, Supertest, PostgreSQL efímero y transporte de mail falso. Revisar el costo dominante y medir tiempos en un entorno controlado. Correr `npm run build`, `npm test`, `npm run lint` y `npm run typecheck`.

## Decisiones

- Las cuotas tienen ventanas con vencimiento y limpieza en memoria. Se reinician con el proceso. La IP se toma de Express (`TRUST_PROXY_HOPS`) y se agrupa con el criterio existente de IPv6.
- La anti-enumeración compara los casos dentro de cada flujo. El registro y el reenvío mantienen `202` y un mensaje neutro, y el login fallido mantiene `401` y «Email o contraseña incorrectos».
- El reenvío comparte el adaptador de mails y su cupo diario. La recuperación es parte del #38. La interfaz de registro y reenvío corresponde al #72.

## Verificación local

- `npm run build`, `npm run lint` y `npm run typecheck` en verde.
- `npm test` en verde con 267 pruebas, incluida la suite con PostgreSQL efímero y la muestra de latencia activada. Los límites por IP se probaron con un proxy de confianza simulado. La confirmación de `TRUST_PROXY_HOPS` en Render queda pendiente.

## Muestra local de latencia

Se midieron 20 pedidos por caso después de 6 rondas de calentamiento, alternando el orden de los pedidos. La API corrió con PostgreSQL efímero y correo simulado. Los logins de la muestra usaron los parámetros Argon2id actuales de Cartio.

| Caso | p50 (ms) | p95 (ms) |
|---|---:|---:|
| Registro de email nuevo | 61,66 | 71,70 |
| Registro de email existente | 59,27 | 68,55 |
| Login con email inexistente | 55,94 | 62,03 |
| Login con contraseña incorrecta | 55,52 | 58,11 |
| Reenvío para usuario sin verificar | 13,18 | 15,41 |
| Reenvío para usuario verificado | 12,71 | 14,16 |

El reenvío usa un `INSERT … SELECT` con la misma consulta para ambos casos. Solo genera una fila si la cuenta sigue activa y sin verificar. La diferencia de p50 bajó de 2,83 ms a 0,47 ms entre las dos muestras locales.

Para repetir la medición:

```bash
DOCKER_AUTH_CONFIG='{}' LOG_LEVEL=silent CARTIO_AUTH_TIMING_SAMPLE=1 \
  npm run test:integration -w apps/api -- test/integration/auth-account-limits.test.ts \
  -t 'mide percentiles' --disableConsoleIntercept --reporter=verbose
```
