import { randomBytes, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createCheckoutQrTokens } from './stamps-qr-token.ts';

const key = randomBytes(32).toString('hex');

describe('firma del QR del cliente', () => {
  it('rn03 conserva la identidad y vence exactamente a los 60 segundos', async () => {
    const tokens = createCheckoutQrTokens(key);
    const now = new Date('2026-01-01T00:00:00.000Z');
    const customerId = randomUUID();
    const qr = await tokens.issue(customerId, now);
    const beforeExpiry = new Date(now.getTime() + 59_999);
    await expect(tokens.verify(qr.token, beforeExpiry)).resolves.toEqual({
      customerId,
      jti: qr.jti,
    });
    await expect(tokens.verify(qr.token, qr.expiresAt)).resolves.toBeNull();
  });

  it('rn03 rechaza la firma de otra clave y la emisión futura', async () => {
    const tokens = createCheckoutQrTokens(key);
    const otherTokens = createCheckoutQrTokens(randomBytes(32).toString('hex'));
    const now = new Date('2026-01-01T00:00:00.000Z');
    const qr = await otherTokens.issue(randomUUID(), now);
    const later = await tokens.issue(randomUUID(), new Date(now.getTime() + 1000));
    await expect(tokens.verify(qr.token, now)).resolves.toBeNull();
    await expect(tokens.verify(later.token, now)).resolves.toBeNull();
  });

  it('rn03 liga el QR a su comercio y emisor y separa los dos tipos', async () => {
    const tokens = createCheckoutQrTokens(key);
    const now = new Date('2026-01-01T00:00:00.000Z');
    const merchantId = randomUUID();
    const issuedBy = randomUUID();
    const qr = await tokens.issueMerchant(merchantId, issuedBy, now);
    const customerQr = await tokens.issue(randomUUID(), now);
    await expect(tokens.verifyMerchant(qr.token, now)).resolves.toEqual({
      jti: qr.jti,
      merchantId,
      issuedBy,
    });
    await expect(tokens.verify(qr.token, now)).resolves.toBeNull();
    await expect(tokens.verifyMerchant(customerQr.token, now)).resolves.toBeNull();
    await expect(tokens.verifyMerchant(qr.token, qr.expiresAt)).resolves.toBeNull();
  });
});
