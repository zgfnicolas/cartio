# Access token, refresh token y sesiones

Antes de implementar, leé `apps/api/src/db/schema/` para ver las columnas reales de `sessions`. Si falta alguna de las que usa este diseño (por ejemplo, `used_at` o `familia_id`), agregarla es una migración: requiere confirmación y actualizar `docs/data_model.md`.

## Ficha de cada credencial
| Credencial | Dónde vive | Cuánto dura | Cómo rota | Cómo se revoca | Si la roban |
|---|---|---|---|---|---|
| Access JWT | Memoria del front | 15 min (constante `ACCESS_TOKEN_TTL_SECONDS` de `lib/access-token.ts`) | Se pide otro con el refresh | No se revoca: vence solo | Sirve hasta 15 min |
| Refresh opaco | Cookie `HttpOnly` + hash en `sessions` | Vida absoluta de la familia: `REFRESH_TOKEN_TTL_DAYS` desde el login | En cada uso | `revoked_at` en la fila o en todas las del usuario | El primer uso doble revoca todo |

## Access token (jose, HS256 con `JWT_SECRET`)
```ts
import { SignJWT, jwtVerify } from 'jose';

const key = new TextEncoder().encode(env.JWT_SECRET); // ≥ 32 bytes aleatorios
const ISS = 'cartio-api', AUD = 'cartio-web';

export async function emitAccess(u: { id: UserId; role: RoleGlobal; emailVerified: boolean }) {
  return new SignJWT({ role: u.role, ev: u.emailVerified })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setSubject(u.id).setIssuer(ISS).setAudience(AUD)
    .setIssuedAt().setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`).setJti(crypto.randomUUID())
    .sign(key);
}

const ClaimsSchema = z.object({ sub: z.uuid(), role: z.enum(['customer', 'admin']), ev: z.boolean() });

export async function verifyAccess(token: string) {
  const { payload } = await jwtVerify(token, key, {
    algorithms: ['HS256'], issuer: ISS, audience: AUD, typ: 'at+jwt', // allowlist: nunca el alg del token
  });
  return ClaimsSchema.parse(payload);
}
```
- En el token van solo los roles **globales** (`customer`, `admin`). Dueño y empleado se consultan en cada pedido.
- `requireAuth` lee `Authorization: Bearer`, verifica y deja `req.user`. Si falla, `UnauthenticatedError` (401) con el mismo formato RFC 9457.

## Cookie del refresh
```ts
const COOKIE = '__Secure-refresh'; // __Secure- exige Secure; no usamos __Host- porque el Path es acotado
const cookieOptions = {
  httpOnly: true,
  secure: true,                 // los navegadores aceptan Secure en http://localhost
  sameSite: 'strict',
  path: '/api/v1/auth',         // solo viaja a refresh y logout
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
} as const;
res.cookie(COOKIE, refresh, cookieOptions);
res.clearCookie(COOKIE, { ...cookieOptions, maxAge: undefined }); // al borrar, los mismos atributos
```

## Rotación con detección de reutilización
```ts
// sessions.service.ts
const hash = (t: string) => createHash('sha256').update(t).digest('base64url');

export async function refresh(presented: string | undefined, meta: CustomerMeta) {
  if (!presented) throw new UnauthenticatedError('Sin sesión');
  return deps.db.transaction(async (tx) => {
    // Consumo atómico: solo uno de dos pedidos concurrentes gana
    const current = await deps.repo.consume(tx, hash(presented));
    // UPDATE sessions SET used_at = now()
    //  WHERE token_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING *
    if (!current) {
      const preview = await deps.repo.findByHash(tx, hash(presented));
      if (preview?.usedAt && !preview.revokedAt) {
        await deps.repo.revokeAllForUser(tx, preview.userId); // reutilización: token robado o bug
        deps.logger.warn({ userId: preview.userId }, 'refresh_reused');
      }
      throw new UnauthenticatedError('Sesión inválida');
    }
    const next = randomBytes(32).toString('base64url'); // 256 bits
    await deps.repo.insert(tx, {
      userId: current.userId,
      tokenHash: hash(next),
      expiresAt: current.expiresAt, // no se extiende: la vida de la familia es absoluta
      userAgent: meta.userAgent,
    });
    const user = await deps.users.get(tx, current.userId);
    return { refresh: next, access: await emitAccess(user) };
  });
}
```
- Si el usuario fue desactivado, el refresh también falla.
- **Concurrencia legítima:** dos pestañas que refrescan a la vez parecen una reutilización. El front tiene que serializar el refresh (single-flight: una sola promesa de refresh compartida). Si aun así hace falta, un período de gracia corto (unos segundos) en el que el refresh recién usado devuelve el mismo sucesor, en lugar de revocar.
- Limpieza de filas vencidas: una tarea idempotente disparada desde afuera (no `setInterval`).

## Logout
`POST /api/v1/auth/logout`: revoca la fila del refresh presentado, borra la cookie con los mismos atributos y responde `204`, aunque la cookie no exista (idempotente). "Cerrar sesión en todos los dispositivos" revoca todas las filas del usuario.

## CSRF
- La defensa principal es `SameSite=Strict` + mismo sitio (rewrite de Vercel). El access token va en un header, así que el resto de las mutaciones no dependen de cookies y no son CSRF-ables.
- Defensa en profundidad en `/auth/refresh` y `/auth/logout`, que sí usan la cookie: rechazar con 403 si `Sec-Fetch-Site` existe y no es `same-origin` (o `none`), o, sin ese header, si `Origin` no es `WEB_ORIGIN`.
- Nunca mutaciones con GET. CORS no protege contra CSRF.

## El front (apps/web)
- El access token en una variable de módulo (memoria), nunca en `localStorage`. Al recargar la página, se pide uno con `POST /auth/refresh`.
- El cliente propio de `src/lib/` (ADR 0011): ante un 401, un solo refresh compartido y un único reintento del pedido. Si el refresh falla, se manda al login.
- Logout: llamar al endpoint y descartar el token de memoria.
