import { describe, expect, it } from 'vitest';

import { sessionRoleFor } from './session-role';

const customer = { role: 'customer', emailVerified: true } as const;

describe('sessionRoleFor (#369)', () => {
  it('sin perfil no hay rol', () => {
    expect(sessionRoleFor(undefined, [])).toBeUndefined();
  });

  it('rn27 el admin nunca se etiqueta como dueño ni empleado', () => {
    const admin = { role: 'admin', emailVerified: true } as const;
    expect(sessionRoleFor(admin, [{ role: 'owner' }, { role: 'staff' }])).toBe('admin');
    expect(sessionRoleFor(admin, undefined)).toBe('admin');
  });

  it('rn22 un cliente sin verificar es cliente, sin esperar membresías', () => {
    expect(sessionRoleFor({ role: 'customer', emailVerified: false }, undefined)).toBe('customer');
  });

  it('mientras no llegan las membresías no hay rol', () => {
    expect(sessionRoleFor(customer, undefined)).toBeUndefined();
  });

  it('dueño gana sobre empleado, y sin membresías es cliente', () => {
    expect(sessionRoleFor(customer, [{ role: 'staff' }, { role: 'owner' }])).toBe('owner');
    expect(sessionRoleFor(customer, [{ role: 'staff' }])).toBe('staff');
    expect(sessionRoleFor(customer, [])).toBe('customer');
  });
});
