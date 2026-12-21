# Seguridad y límites en Express

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

## Políticas de permisos
Cartio tiene tres políticas (`.agents/rules/api.md`). Todas van en la ruta, antes del validador:

| Política | Cuándo |
|---|---|
| `requireAuth` | Cualquier usuario logueado: lee y verifica el JWT de `Authorization: Bearer` y deja `req.user` |
| `requireRole('admin')` | Acciones de plataforma |
| `requireMembership(['owner', 'staff'])` | Acciones sobre un comercio: comprueba que el usuario pertenezca al comercio del path con ese rol |

- Si la acción no está en la matriz de `docs/roles.md`, detenete y preguntá. No inventes permisos.
- La política es la primera barrera. La segunda es la consulta: el repositorio filtra por `userId` o `merchantId` del token, nunca por un id del body.
- Recurso inexistente o ajeno → `NotFoundError` (404), así no se revela que existe.
- Implementación de tokens y sesiones: `identity-sessions-authorization`.

## CORS y cookies
- En producción el navegador ve un solo sitio (rewrite de Vercel), así que CORS no se usa. En local, `WEB_ORIGIN` es la única origin permitida, con `credentials: true`. Nunca `*` con credenciales.
- La única cookie es la del refresh token: `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. Ver `identity-sessions-authorization`.

## Rate limiting
Render corre una sola instancia, así que alcanza con el store en memoria de `express-rate-limit`. Si un día hay más de una instancia, el store tiene que ser compartido (PostgreSQL); con varias réplicas, el de memoria deja de limitar.

```ts
// Ejemplo (el límite real se arma en apps/api/src/app.ts):
import { rateLimit } from 'express-rate-limit';

const enProblemJson = { // el 429 sale con el mismo formato que el resto de los errores
  handler: (req, res) => {
    res.status(429).type('application/problem+json').json({
      type: 'about:blank', title: 'Demasiadas solicitudes', status: 429, code: 'RATE_LIMITED', requestId: req.id,
    });
  },
} satisfies Partial<Parameters<typeof rateLimit>[0]>;

export const generalLimiter = () => rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  ...enProblemJson,
});

export const loginLimiter = () => rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true, // frena la fuerza bruta de credenciales
  keyGenerator: (req) => `${req.ip}:${String((req.body as { email?: unknown })?.email ?? '').toLowerCase()}`,
  ...enProblemJson,
});
```
- `req.ip` es correcto solo con `trust proxy` bien configurado. Si no, todos los usuarios comparten la IP del proxy.
- Límites propios para flujos sensibles: login, registro, recuperación de contraseña, validación de QR y consultas a la IA. Para la IA, el tope diario por usuario sale de `ASSISTANT_DAILY_QUERY_LIMIT` y vive en la base.
- El DDoS volumétrico no se frena acá: eso es tarea del borde (Vercel o Render).

## Idempotencia
Para POST con efectos que el cliente puede reintentar (un canje, la validación de un QR), la garantía va en PostgreSQL, en la misma transacción que la operación. No en un `Map` en memoria.

1. **Restricción natural.** Muchas operaciones de Cartio ya son idempotentes por una regla: RN-02 (una visita por día) y RN-11 (una reseña por visita) se garantizan con un índice único, y el token QR de un solo uso (RN-03) se consume con un `UPDATE … WHERE used_at IS NULL RETURNING`. Es el mecanismo preferido.
2. **Idempotency-Key**, cuando no hay restricción natural. Tabla `idempotency_keys (user_id, operation, key, huella, status, http_status, reply, expires_at)` con PK compuesta. Se reserva con `INSERT … ON CONFLICT DO NOTHING RETURNING` dentro de la transacción, y se responde así:

| Situación | Respuesta |
|---|---|
| Falta la clave en una operación que la exige | 400 |
| Clave nueva | Se procesa y se guarda la respuesta |
| Misma clave y misma huella, ya completada | La respuesta guardada + `Idempotent-Replayed: true` |
| Misma clave, en curso | 409 |
| Misma clave con otro payload | 422 |

Crear esa tabla es una migración: requiere confirmación y actualizar `docs/data_model.md`.

## Contraseñas
`argon2` async (argon2id). Nunca hashing síncrono en una petición.
