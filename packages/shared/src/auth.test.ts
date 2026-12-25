import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEMO_ROLES, demoLoginRequestSchema, demoRoleSchema } from './index.ts';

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
