import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ONBOARDING_REQUEST_ACCEPTED_MESSAGE,
  merchantOnboardingRequestSchema,
  merchantOnboardingResponseSchema,
} from './index.ts';

const validBase = {
  merchantName: 'Café Andén',
  typeSlug: 'cafe' as const,
  address: 'Junín 1420, Corrientes',
  ownerName: 'Lucía Gómez',
  ownerEmail: 'lucia@example.com',
};

describe('merchantOnboardingRequestSchema (#291)', () => {
  it('acepta los campos obligatorios y normaliza espacios y email', () => {
    const parsed = merchantOnboardingRequestSchema.parse({
      merchantName: '  Café Andén  ',
      typeSlug: 'cafe',
      address: '  Junín 1420, Corrientes  ',
      ownerName: '  Lucía Gómez  ',
      ownerEmail: '  LUCIA@Example.COM ',
    });

    assert.deepEqual(parsed, {
      merchantName: 'Café Andén',
      typeSlug: 'cafe',
      address: 'Junín 1420, Corrientes',
      ownerName: 'Lucía Gómez',
      ownerEmail: 'lucia@example.com',
    });
  });

  it('acepta teléfono y comentarios válidos y normaliza cadenas vacías a undefined', () => {
    const withOptionals = merchantOnboardingRequestSchema.parse({
      ...validBase,
      phone: '  +54 379 4401122  ',
      notes: '  Abrimos de lunes a sábado de 8 a 21 hs.  ',
    });
    assert.equal(withOptionals.phone, '+54 379 4401122');
    assert.equal(withOptionals.notes, 'Abrimos de lunes a sábado de 8 a 21 hs.');

    const withBlanks = merchantOnboardingRequestSchema.parse({
      ...validBase,
      phone: '   ',
      notes: '',
    });
    assert.equal(withBlanks.phone, undefined);
    assert.equal(withBlanks.notes, undefined);
  });

  it('rechaza tipos de comercio inválidos, emails inválidos, longitudes fuera de rango, NUL y campos extra', () => {
    for (const invalid of [
      { ...validBase, typeSlug: 'kiosco' },
      { ...validBase, ownerEmail: 'sin-arroba' },
      { ...validBase, merchantName: 'A' },
      { ...validBase, merchantName: 'x'.repeat(81) },
      { ...validBase, merchantName: 'Café\0Andén' },
      { ...validBase, address: 'AB' },
      { ...validBase, address: 'x'.repeat(201) },
      { ...validBase, ownerName: '' },
      { ...validBase, phone: '12345' },
      { ...validBase, phone: '1'.repeat(41) },
      { ...validBase, notes: 'n'.repeat(501) },
      { ...validBase, notes: 'hola\0mundo' },
      { ...validBase, active: true },
    ]) {
      assert.equal(merchantOnboardingRequestSchema.safeParse(invalid).success, false);
    }
  });
});

describe('merchantOnboardingResponseSchema (#291)', () => {
  it('valida el mensaje fijo de aceptación', () => {
    assert.deepEqual(
      merchantOnboardingResponseSchema.parse({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE }),
      { message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE },
    );
    assert.equal(
      merchantOnboardingResponseSchema.safeParse({ message: 'Otro texto' }).success,
      false,
    );
  });
});
