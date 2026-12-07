import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';

const issuer = 'cartio-api';
const audience = 'cartio-checkout';
const type = 'cartio-qr+jwt';
const ttlSeconds = 60;
const claimsSchema = z
  .object({
    sub: z.uuid(),
    jti: z.uuid(),
    kind: z.literal('customer'),
    iat: z.number().int().nonnegative(),
    exp: z.number().int(),
  })
  .refine(({ iat, exp }) => exp - iat === ttlSeconds);

export function createCustomerQrTokens(secret: string) {
  const key = new TextEncoder().encode(secret);
  return {
    async issue(customerId: string, now: Date) {
      const iat = Math.floor(now.getTime() / 1000);
      const exp = iat + ttlSeconds;
      const jti = randomUUID();
      const token = await new SignJWT({ kind: 'customer' })
        .setProtectedHeader({ alg: 'HS256', typ: type })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject(customerId)
        .setJti(jti)
        .setIssuedAt(iat)
        .setExpirationTime(exp)
        .sign(key);
      return {
        token,
        jti,
        customerId,
        issuedAt: new Date(iat * 1000),
        expiresAt: new Date(exp * 1000),
      };
    },

    async verify(token: string, now: Date) {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: ['HS256'],
          issuer,
          audience,
          typ: type,
          currentDate: now,
          requiredClaims: ['exp', 'iat', 'sub', 'jti'],
        });
        const result = claimsSchema.safeParse(payload);
        if (result.success && result.data.iat <= Math.floor(now.getTime() / 1000)) {
          return { jti: result.data.jti, customerId: result.data.sub };
        }
        return null;
      } catch {
        return null;
      }
    },
  };
}

export type CustomerQrTokens = ReturnType<typeof createCustomerQrTokens>;
