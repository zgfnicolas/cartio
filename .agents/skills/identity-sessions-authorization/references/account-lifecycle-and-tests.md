# Ciclo de vida de la cuenta, eventos y tests de abuso

## Flujos (tabla `verification_tokens`, solo hashes)
| Flujo | Controles |
|---|---|
| Registro | Política de contraseñas + chequeo de filtradas; email de verificación con token de un solo uso; la respuesta no revela si el email ya existía ("Te enviamos un correo") |
| Verificación de email (RN-22) | Token aleatorio de ≥ 128 bits, guardado hasheado, de un solo uso, que vence (24 h); consumo atómico (`UPDATE … WHERE used_at IS NULL AND expires_at > now() RETURNING`) |
| Recuperación de contraseña | Token como el anterior, de 15 a 60 min; el link se arma con `WEB_ORIGIN` fijo, **nunca** con el header `Host`; al completar: revocar todas las sesiones y avisar por correo |
| Cambio de contraseña | Pedir la contraseña actual; revocar las otras sesiones; avisar por correo |
| Cambio de email | Pedir la contraseña; confirmar en el email nuevo; avisar al anterior |
| Baja de cuenta | Pedir la contraseña; el usuario no se borra: se anonimiza en una transacción según RN-23 y `docs/data_model.md` (sesiones revocadas, tokens de verificación borrados, `password_hash` invalidado) y `requireAuth` rechaza a un usuario dado de baja |

- Rate limit estricto en todos estos endpoints, por destino (email) y por origen (IP).
- Los correos salen por la API HTTPS de Mailjet en prueba y producción (Render gratuito bloquea SMTP) y por Nodemailer a Mailpit en local (ADR 0005). Un fallo del SMTP no confirma ni niega la existencia de la cuenta.

## Eventos de seguridad (logs)
`login.ok`, `login.failed`, `refresh_reused`, `session.revoked`, `sessions.all_revoked`, `password.cambiada`, `password.reset_requested`, `password.reset_completed`, `email.verificado`, `authz.denegada`, `role.cambiado`, `staff.quitado`.

Cada evento lleva el `userId`, la IP, el user agent, el `requestId` y el resultado. Nunca contraseñas, tokens, hashes ni el email completo. Conviene vigilar sobre todo los picos de `login.failed` y cualquier `refresh_reused`.

## Tests de abuso
| Ataque | Test |
|---|---|
| Robo de refresh | Usar dos veces el mismo refresh → 401 y todas las sesiones del usuario revocadas |
| Logout | Reusar el refresh después del logout → 401 |
| Cambio de contraseña | Los otros refresh quedan inválidos |
| JWT manipulado | `alg: none`, otra firma, otro `aud` o `iss`, o vencido → 401 |
| CSRF | `POST /auth/refresh` con `Sec-Fetch-Site: cross-site` o un `Origin` ajeno → 403 |
| Enumeración | Login, registro y recuperación responden igual con emails existentes e inexistentes |
| Fuerza bruta | N fallos → 429 con `Retry-After` |
| Reset | Un token de recuperación usado dos veces, o vencido → rechazado |
| BOLA | Una visita, canje o reseña de otro → 404 |
| BFLA | Un empleado editando el menú → 403; un cliente en una ruta de admin → 403 |
| Escalada | Un body con `role`, `merchantId` o `emailVerified` → 400 (`strictObject`) |
| RN-22 | Sin el email verificado, sumar un sello o reseñar → rechazado |
| Separación en la caja (RN-08) | Un empleado confirmando su propia visita → rechazado |

```ts
it('revoca todas las sesiones si se reutiliza un refresh', async () => {
  const { cookie } = await ctx.login('cliente@demo');
  const r1 = await request(ctx.app).post('/api/v1/auth/refresh').set('Cookie', cookie);
  expect(r1.status).toBe(200);
  const r2 = await request(ctx.app).post('/api/v1/auth/refresh').set('Cookie', cookie); // el viejo otra vez
  expect(r2.status).toBe(401);
  const r3 = await request(ctx.app).post('/api/v1/auth/refresh').set('Cookie', r1.headers['set-cookie']);
  expect(r3.status).toBe(401); // el sucesor también quedó revocado
});
```

## Antipatrones
Tokens en `localStorage` · refresh en claro en la base · refresh sin rotación o reutilizable · extender la vida de la familia en cada refresh · `alg` tomado del token · JWT sin `aud`/`iss` · roles por comercio dentro del JWT · cookies sin `HttpOnly`/`Secure`/`SameSite` · logout que solo borra la cookie · reglas de composición o vencimiento periódico de contraseñas · no chequear las filtradas · bloquear el pegado · mensajes distintos para "no existe" y "contraseña incorrecta" · link de reset armado con `Host` · tokens de reset reutilizables · autorización solo en la UI · solo rol, sin chequeo por objeto · 403 que revela que el recurso existe · filtrar listados en memoria · el comercio tomado del body · fail open si la base no responde · tokens o contraseñas en los logs.

## Definition of Done
- argon2id con rehash; política de contraseñas documentada como regla; chequeo de filtradas.
- Access JWT con allowlist de algoritmos, `iss`, `aud` y `exp`; refresh rotado, hasheado, con vida absoluta y detección de reutilización.
- Cookie `HttpOnly; Secure; SameSite=Strict` con Path acotado; chequeo de origen en refresh y logout.
- Sin enumeración; rate limit en login, registro y recuperación.
- Políticas por ruta según `docs/roles.md`; autorización por objeto en la consulta; 404 para lo ajeno; test de privado por defecto.
- Los tests de abuso de la tabla en verde; `npm test`, `lint` y `typecheck` en verde.
- `docs/roles.md`, `docs/business_rules.md` o el ADR actualizados si cambió algo de eso.
