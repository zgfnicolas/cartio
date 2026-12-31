import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEMO_ROLES,
  demoLoginRequestSchema,
  changePasswordRequestSchema,
  demoRoleSchema,
  registerRequestSchema,
  resendVerificationRequestSchema,
  verifyEmailResponseSchema,
} from './index.ts';

describe('demoLoginRequestSchema (#290)', () => {
  it('acepta los tres roles cerrados de demo', () => {
    assert.deepEqual(DEMO_ROLES, ['customer', 'staff', 'owner']);
    for (const role of DEMO_ROLES) {
      assert.equal(demoRoleSchema.parse(role), role);
      assert.deepEqual(demoLoginRequestSchema.parse({ role }), { role });
    }
  });

  it('rn27 rechaza el rol admin en el acceso de demo', () => {
    assert.equal(demoLoginRequestSchema.safeParse({ role: 'admin' }).success, false);
  });

  it('rechaza roles desconocidos, pedidos sin rol y campos extra', () => {
    assert.equal(demoLoginRequestSchema.safeParse({ role: 'superadmin' }).success, false);
    assert.equal(demoLoginRequestSchema.safeParse({}).success, false);
    assert.equal(
      demoLoginRequestSchema.safeParse({
        role: 'customer',
        email: 'otro@example.com',
        password: 'clave',
      }).success,
      false,
    );
  });
});

describe('registro sin contraseña (#434, RN-22)', () => {
  const registration = { name: 'Juan Pérez', email: 'JUAN@example.test ', termsAccepted: true };

  it('rn22 acepta el registro con nombre, email y términos, y normaliza el email', () => {
    assert.deepEqual(registerRequestSchema.parse(registration), {
      ...registration,
      email: 'juan@example.test',
    });
  });

  it('rn22 rechaza una contraseña en el registro', () => {
    assert.equal(
      registerRequestSchema.safeParse({ ...registration, password: 'una frase larga' }).success,
      false,
    );
  });

  it('rn22 el reenvío exige un email y rechaza campos extra', () => {
    assert.deepEqual(resendVerificationRequestSchema.parse({ email: ' A@b.test' }), {
      email: 'a@b.test',
    });
    assert.equal(resendVerificationRequestSchema.safeParse(undefined).success, false);
    assert.equal(resendVerificationRequestSchema.safeParse({}).success, false);
    assert.equal(
      resendVerificationRequestSchema.safeParse({ email: 'a@b.test', x: 1 }).success,
      false,
    );
  });

  it('rn22 la respuesta de verificar trae solo el email', () => {
    assert.deepEqual(verifyEmailResponseSchema.parse({ email: 'a@b.test' }), { email: 'a@b.test' });
    assert.equal(verifyEmailResponseSchema.safeParse({}).success, false);
  });
});

describe('changePasswordRequestSchema (#435, RN-46)', () => {
  const valid = {
    currentPassword: 'actual',
    newPassword: 'una frase nueva larga',
    signOutOtherSessions: true,
  };

  it('rn46 acepta la actual, una nueva de 10 caracteres o más y la opción de cerrar sesiones', () => {
    assert.deepEqual(changePasswordRequestSchema.parse(valid), valid);
  });

  it('rn46 rechaza una nueva corta, una actual vacía, la opción ausente y campos de más', () => {
    for (const input of [
      { ...valid, newPassword: 'corta' },
      { ...valid, currentPassword: '' },
      { currentPassword: valid.currentPassword, newPassword: valid.newPassword },
      { ...valid, extra: true },
    ]) {
      assert.equal(changePasswordRequestSchema.safeParse(input).success, false);
    }
  });
});
