import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';

export const ACCESS_TOKEN_ISSUER = 'cartio-api';
export const ACCESS_TOKEN_AUDIENCE = 'cartio-web';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

const roleSchema = z.enum(['customer', 'admin']);
const claimsSchema = z.object({
  sub: z.uuid(),
  role: roleSchema,
  ev: z.boolean(),
  iss: z.literal(ACCESS_TOKEN_ISSUER),
  aud: z.literal(ACCESS_TOKEN_AUDIENCE),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
  jti: z.uuid(),
  sid: z.uuid().optional(),
});

export type AccessTokenPrincipal = {
  userId: string;
  role: z.infer<typeof roleSchema>;
  emailVerified: boolean;
};

export type AccessTokenClaims = AccessTokenPrincipal & { issuedAt: number; familyId?: string };

export class InvalidAccessTokenError extends Error {
  constructor() {
    super('El access token no es válido');
    this.name = 'InvalidAccessTokenError';
  }
}

export function createAccessTokenService(config: { secret: string; now?: () => Date }) {
  const key = new TextEncoder().encode(config.secret);
  if (key.byteLength < 32) throw new Error('JWT_SECRET tiene que tener al menos 32 bytes');

  const now = config.now ?? (() => new Date());

  return {
    async sign(principal: AccessTokenPrincipal & { familyId?: string }): Promise<string> {
      const issuedAt = Math.floor(now().getTime() / 1000);
      return new SignJWT({
        role: principal.role,
        ev: principal.emailVerified,
        sid: principal.familyId,
      })
        .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
        .setSubject(principal.userId)
        .setIssuer(ACCESS_TOKEN_ISSUER)
        .setAudience(ACCESS_TOKEN_AUDIENCE)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + ACCESS_TOKEN_TTL_SECONDS)
        .setJti(randomUUID())
        .sign(key);
    },

    async verify(token: string): Promise<AccessTokenClaims> {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: ['HS256'],
          issuer: ACCESS_TOKEN_ISSUER,
          audience: ACCESS_TOKEN_AUDIENCE,
          typ: 'at+jwt',
          currentDate: now(),
        });
        const claims = claimsSchema.parse(payload);
        return {
          userId: claims.sub,
          role: claims.role,
          emailVerified: claims.ev,
          issuedAt: claims.iat,
          ...(claims.sid && { familyId: claims.sid }),
        };
      } catch {
        throw new InvalidAccessTokenError();
      }
    },
  };
}
