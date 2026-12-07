import { createHmac, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { z } from 'zod';

const issuer = 'cartio-api';
const audience = 'cartio-checkout';
const type = 'cartio-qr+jwt';
const ttlSeconds = 60;
const commonClaims = z.object({
  sub: z.uuid(),
  jti: z.uuid(),
  iat: z.number().int().nonnegative(),
  exp: z.number().int(),
});
const claimsSchema = z
  .discriminatedUnion('kind', [
    commonClaims.extend({ kind: z.literal('customer') }),
    commonClaims.extend({ kind: z.literal('merchant'), issuedBy: z.uuid() }),
  ])
  .refine(({ iat, exp }) => exp - iat === ttlSeconds);

export function createCheckoutQrTokens(secret: string) {
  const key = new TextEncoder().encode(secret);
  async function issue(subject: string, data: JWTPayload, now: Date) {
    const iat = Math.floor(now.getTime() / 1000);
    const exp = iat + ttlSeconds;
    const jti = randomUUID();
    const token = await new SignJWT(data)
      .setProtectedHeader({ alg: 'HS256', typ: type })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(subject)
      .setJti(jti)
      .setIssuedAt(iat)
      .setExpirationTime(exp)
      .sign(key);
    return {
      token,
      jti,
      issuedAt: new Date(iat * 1000),
      expiresAt: new Date(exp * 1000),
    };
  }

  async function verify(token: string, now: Date) {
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
        return result.data;
      }
      return null;
    } catch {
      return null;
    }
  }

  return {
    async issue(customerId: string, now: Date) {
      return { ...(await issue(customerId, { kind: 'customer' }, now)), customerId };
    },
    async issueMerchant(merchantId: string, issuedBy: string, now: Date) {
      return {
        ...(await issue(merchantId, { kind: 'merchant', issuedBy }, now)),
        merchantId,
        issuedBy,
      };
    },
    async verify(token: string, now: Date) {
      const claims = await verify(token, now);
      return claims?.kind === 'customer' ? { jti: claims.jti, customerId: claims.sub } : null;
    },
    async verifyMerchant(token: string, now: Date) {
      const claims = await verify(token, now);
      return claims?.kind === 'merchant'
        ? { jti: claims.jti, merchantId: claims.sub, issuedBy: claims.issuedBy }
        : null;
    },
    scanFingerprint(body: string) {
      return createHmac('sha256', key)
        .update('cartio:merchant-qr-scan:')
        .update(body)
        .digest('hex');
    },
  };
}

export type CheckoutQrTokens = ReturnType<typeof createCheckoutQrTokens>;
