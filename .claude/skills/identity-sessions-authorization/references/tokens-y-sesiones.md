# Access token, refresh token y sesiones

Antes de implementar, leé `apps/api/src/db/schema/` para ver las columnas reales de `sesiones`. Si falta alguna de las que usa este diseño (por ejemplo, `usada_en` o `familia_id`), agregarla es una migración: requiere confirmación y actualizar `docs/data_model.md`.

## Ficha de cada credencial
| Credencial | Dónde vive | Cuánto dura | Cómo rota | Cómo se revoca | Si la roban |
|---|---|---|---|---|---|
| Access JWT | Memoria del front | `ACCESS_TOKEN_TTL_MINUTES` (15) | Se pide otro con el refresh | No se revoca: vence solo | Sirve hasta 15 min |
| Refresh opaco | Cookie `HttpOnly` + hash en `sesiones` | Vida absoluta de la familia: `REFRESH_TOKEN_TTL_DAYS` desde el login | En cada uso | `revocada_en` en la fila o en todas las del usuario | El primer uso doble revoca todo |

## Access token (jose, HS256 con `JWT_SECRET`)
```ts
import { SignJWT, jwtVerify } from 'jose';

const clave = new TextEncoder().encode(env.JWT_SECRET); // ≥ 32 bytes aleatorios
const ISS = 'cartio-api', AUD = 'cartio-web';

export async function emitirAccess(u: { id: UsuarioId; rol: RolGlobal; emailVerificado: boolean }) {
  return new SignJWT({ rol: u.rol, ev: u.emailVerificado })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setSubject(u.id).setIssuer(ISS).setAudience(AUD)
    .setIssuedAt().setExpirationTime(`${env.ACCESS_TOKEN_TTL_MINUTES}m`).setJti(crypto.randomUUID())
    .sign(clave);
}

const ClaimsSchema = z.object({ sub: z.uuid(), rol: z.enum(['cliente', 'admin']), ev: z.boolean() });

export async function verificarAccess(token: string) {
  const { payload } = await jwtVerify(token, clave, {
    algorithms: ['HS256'], issuer: ISS, audience: AUD, typ: 'at+jwt', // allowlist: nunca el alg del token
  });
  return ClaimsSchema.parse(payload);
}
```
- En el token van solo los roles **globales** (`cliente`, `admin`). Dueño y empleado se consultan en cada pedido.
- `requireAuth` lee `Authorization: Bearer`, verifica y deja `req.usuario`. Si falla, `UnauthenticatedError` (401) con el mismo formato RFC 9457.

## Cookie del refresh
```ts
const COOKIE = '__Secure-refresh'; // __Secure- exige Secure; no usamos __Host- porque el Path es acotado
const opcionesCookie = {
  httpOnly: true,
  secure: true,                 // los navegadores aceptan Secure en http://localhost
  sameSite: 'strict',
  path: '/api/v1/auth',         // solo viaja a refresh y logout
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
} as const;
res.cookie(COOKIE, refresh, opcionesCookie);
res.clearCookie(COOKIE, { ...opcionesCookie, maxAge: undefined }); // al borrar, los mismos atributos
```

## Rotación con detección de reutilización
```ts
// sesiones.service.ts
const hash = (t: string) => createHash('sha256').update(t).digest('base64url');

export async function refrescar(presentado: string | undefined, meta: MetaCliente) {
  if (!presentado) throw new UnauthenticatedError('Sin sesión');
  return deps.db.transaction(async (tx) => {
    // Consumo atómico: solo uno de dos pedidos concurrentes gana
    const actual = await deps.repo.consumir(tx, hash(presentado));
    // UPDATE sesiones SET usada_en = now()
    //  WHERE token_hash = $1 AND usada_en IS NULL AND revocada_en IS NULL AND vence_en > now() RETURNING *
    if (!actual) {
      const previa = await deps.repo.buscarPorHash(tx, hash(presentado));
      if (previa?.usadaEn && !previa.revocadaEn) {
        await deps.repo.revocarTodasDelUsuario(tx, previa.usuarioId); // reutilización: token robado o bug
        deps.logger.warn({ usuarioId: previa.usuarioId }, 'refresh_reutilizado');
      }
      throw new UnauthenticatedError('Sesión inválida');
    }
    const nuevo = randomBytes(32).toString('base64url'); // 256 bits
    await deps.repo.insertar(tx, {
      usuarioId: actual.usuarioId,
      tokenHash: hash(nuevo),
      venceEn: actual.venceEn, // no se extiende: la vida de la familia es absoluta
      userAgent: meta.userAgent,
    });
    const usuario = await deps.usuarios.obtener(tx, actual.usuarioId);
    return { refresh: nuevo, access: await emitirAccess(usuario) };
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
- `openapi-fetch` con un middleware: ante un 401, un solo refresh compartido y un único reintento del pedido. Si el refresh falla, se manda al login.
- Logout: llamar al endpoint y descartar el token de memoria.
