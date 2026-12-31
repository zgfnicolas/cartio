import { describe, expect, it } from 'vitest';
import { createAccountRateLimits } from './auth-rate-limits.ts';

const ip = '192.0.2.1';
const email = 'cliente@example.test';
const tooMany = (retryAfterSeconds: number): unknown =>
  expect.objectContaining({
    status: 429,
    code: 'rate_limited',
    retryAfterSeconds,
  });

function setup() {
  let time = 1_780_000_000_000;
  return {
    limits: createAccountRateLimits({ now: () => time }),
    advance: (milliseconds: number) => {
      time += milliseconds;
    },
  };
}

describe('límites de la cuenta', () => {
  it('rnf08 permite cinco registros por hora para una subred de IPv6', () => {
    const { limits, advance } = setup();
    for (let count = 0; count < 5; count += 1) limits.consumeRegistration('2001:db8:0:1::1');
    expect(() => limits.consumeRegistration('2001:db8:0:2::1')).toThrow(tooMany(3600));
    expect(() => limits.consumeRegistration('2001:db8:0:100::1')).not.toThrow();
    advance(3_600_000);
    expect(() => limits.consumeRegistration('2001:db8:0:2::1')).not.toThrow();
  });

  it('rnf08 frena el sexto login por email normalizado y por IP sin cobrar reservas parciales', () => {
    const { limits } = setup();
    for (let count = 0; count < 5; count += 1) limits.reserveLogin(ip, email);
    const otherIp = '192.0.2.2';
    expect(() => limits.reserveLogin(ip, 'otro@example.test')).toThrow(tooMany(900));
    expect(() => limits.reserveLogin(otherIp, ' CLIENTE@EXAMPLE.TEST ')).toThrow(tooMany(900));
    for (let count = 0; count < 5; count += 1) limits.reserveLogin(otherIp, 'otro@example.test');
    expect(() => limits.reserveLogin(otherIp, 'inexistente@example.test')).toThrow(tooMany(900));
  });

  it('rnf08 libera las reservas no fallidas una sola vez y protege la ventana vigente', () => {
    const { limits, advance } = setup();
    const previous = limits.reserveLogin(ip, email);
    for (let count = 0; count < 4; count += 1) limits.reserveLogin(ip, email);
    expect(() => limits.reserveLogin(ip, email)).toThrow(tooMany(900));
    previous();
    previous();
    const pending = limits.reserveLogin(ip, email);
    expect(() => limits.reserveLogin(ip, email)).toThrow(tooMany(900));
    advance(600_000);
    expect(() => limits.reserveLogin(ip, email)).toThrow(tooMany(300));
    advance(300_000);
    for (let count = 0; count < 5; count += 1) limits.reserveLogin(ip, email);
    pending();
    expect(() => limits.reserveLogin(ip, email)).toThrow(tooMany(900));
  });

  it('rnf08 limita el reenvío a tres por email y diez por IP en una hora', () => {
    const { limits, advance } = setup();
    for (let count = 0; count < 3; count += 1) limits.consumeResend(ip, email);
    expect(() => limits.consumeResend('192.0.2.2', email)).toThrow(tooMany(3600));
    for (let count = 0; count < 7; count += 1)
      limits.consumeResend(ip, `otro${count}@example.test`);
    expect(() => limits.consumeResend(ip, 'nuevo@example.test')).toThrow(tooMany(3600));
    advance(3_600_000);
    expect(() => limits.consumeResend(ip, email)).not.toThrow();
  });

  it('rn22 el registro repetido comparte el cupo de reenvío por email y no lanza el 429', () => {
    const { limits, advance } = setup();
    expect([1, 2, 3].map(() => limits.tryConsumeResendEmail(email))).toEqual([true, true, true]);
    expect(limits.tryConsumeResendEmail(' CLIENTE@example.test ')).toBe(false);
    expect(() => limits.consumeResend(ip, email)).toThrow(tooMany(3600));
    expect(limits.tryConsumeResendEmail('otro@example.test')).toBe(true);
    advance(3_600_000);
    expect(limits.tryConsumeResendEmail(email)).toBe(true);
  });

  it('rn46 limita el cambio de contraseña a cinco intentos cada 15 minutos por usuario', () => {
    const { limits, advance } = setup();
    const userId = '5acf62c6-bad3-4b52-88d1-50214def5e54';
    for (let count = 0; count < 5; count += 1) limits.consumePasswordChange(userId);
    expect(() => limits.consumePasswordChange(userId)).toThrow(tooMany(900));
    expect(() =>
      limits.consumePasswordChange('0f3c2a1e-0000-4000-8000-000000000001'),
    ).not.toThrow();
    advance(900_000);
    expect(() => limits.consumePasswordChange(userId)).not.toThrow();
  });

  it('rnf08 limita las fotos a veinte por usuario en un día', () => {
    const { limits, advance } = setup();
    const userId = '5acf62c6-bad3-4b52-88d1-50214def5e54';
    for (let count = 0; count < 20; count += 1) limits.consumePhotoUpload(userId);
    expect(() => limits.consumePhotoUpload(userId)).toThrow(tooMany(86_400));
    expect(() => limits.consumePhotoUpload('0f3c2a1e-0000-4000-8000-000000000001')).not.toThrow();
    advance(86_400_000);
    expect(() => limits.consumePhotoUpload(userId)).not.toThrow();
  });

  it('rnf08 limita los pedidos de canje a cinco por cliente en una hora', () => {
    const { limits, advance } = setup();
    const userId = '5acf62c6-bad3-4b52-88d1-50214def5e54';
    for (let count = 0; count < 5; count += 1) limits.consumeRedemptionRequest(userId);
    expect(() => limits.consumeRedemptionRequest(userId)).toThrow(tooMany(3600));
    expect(() =>
      limits.consumeRedemptionRequest('0f3c2a1e-0000-4000-8000-000000000001'),
    ).not.toThrow();
    advance(3_600_000);
    expect(() => limits.consumeRedemptionRequest(userId)).not.toThrow();
  });

  it('rnf08 limita el acceso rápido de demo a veinte intentos por IP en quince minutos (#290)', () => {
    const { limits, advance } = setup();
    for (let count = 0; count < 20; count += 1) limits.consumeDemoLogin(ip);
    expect(() => limits.consumeDemoLogin(ip)).toThrow(tooMany(900));
    expect(() => limits.consumeDemoLogin('192.0.2.2')).not.toThrow();
    advance(900_000);
    expect(() => limits.consumeDemoLogin(ip)).not.toThrow();
  });

  it('rnf08 limita las solicitudes para sumar comercio a tres por IP en una hora (#291)', () => {
    const { limits, advance } = setup();
    for (let count = 0; count < 3; count += 1) limits.consumeMerchantOnboardingRequest(ip);
    expect(() => limits.consumeMerchantOnboardingRequest(ip)).toThrow(tooMany(3600));
    expect(() => limits.consumeMerchantOnboardingRequest('192.0.2.2')).not.toThrow();
    advance(3_600_000);
    expect(() => limits.consumeMerchantOnboardingRequest(ip)).not.toThrow();
  });
});
