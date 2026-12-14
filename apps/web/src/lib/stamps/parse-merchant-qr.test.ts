import { describe, expect, it } from 'vitest';

import { parseMerchantQrToken } from './parse-merchant-qr';

const toBase64Url = (value: unknown) =>
  btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

const fakeJwt = (payload: unknown) =>
  `${toBase64Url({ alg: 'HS256', typ: 'cartio-qr+jwt' })}.${toBase64Url(payload)}.firma_falsa-123`;

describe('parseMerchantQrToken', () => {
  it('extrae merchantId en minúscula de un QR del comercio válido, incluso con - y _ en base64url', () => {
    const merchantId = 'A0000000-0000-4000-8000-000000000001';
    // `>>>???` produce `/` y `+` en base64 estándar, que en base64url pasan a `_` y `-`.
    const payload = { kind: 'merchant', sub: merchantId, note: '>>>???' };
    const encodedPayload = toBase64Url(payload);
    expect(encodedPayload).toContain('-');
    expect(encodedPayload).toContain('_');

    const token = fakeJwt(payload);

    expect(parseMerchantQrToken(`  ${token}  `)).toEqual({
      token,
      merchantId: merchantId.toLowerCase(),
    });
  });

  it('rechaza un QR del cliente, formatos inválidos, payloads no-objeto o tokens sobredimensionados', () => {
    expect(
      parseMerchantQrToken(
        fakeJwt({ kind: 'customer', sub: '00000000-0000-4000-8000-000000000001' }),
      ),
    ).toBeNull();
    expect(parseMerchantQrToken(fakeJwt({ kind: 'merchant', sub: 'no-es-uuid' }))).toBeNull();
    expect(parseMerchantQrToken(fakeJwt(null))).toBeNull();
    expect(parseMerchantQrToken(fakeJwt('texto-plano'))).toBeNull();
    expect(parseMerchantQrToken('https://cartio.app/comercios/cafe-sur')).toBeNull();
    expect(parseMerchantQrToken('a.b')).toBeNull();
    expect(parseMerchantQrToken('a.b.c.d')).toBeNull();
    expect(parseMerchantQrToken('a..c')).toBeNull();
    expect(parseMerchantQrToken('a.b.')).toBeNull();
    expect(parseMerchantQrToken('a!b.c.d')).toBeNull();
    expect(parseMerchantQrToken('a.no-es-json.c')).toBeNull();
    expect(parseMerchantQrToken('')).toBeNull();

    const oversized = fakeJwt({
      kind: 'merchant',
      sub: '00000000-0000-4000-8000-000000000001',
      pad: 'x'.repeat(1100),
    });
    expect(oversized.length).toBeGreaterThan(1024);
    expect(parseMerchantQrToken(oversized)).toBeNull();
  });
});
