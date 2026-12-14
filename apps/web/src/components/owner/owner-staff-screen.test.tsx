import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '../../../test/msw-server';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { OwnerStaffScreen } from './owner-staff-screen';

const merchantId = '00000000-0000-4000-8000-000000000001';
const staffUrl = apiUrl(`/merchants/${merchantId}/staff`);
const carla = {
  userId: '00000000-0000-4000-8000-000000000002',
  name: 'Carla Ibáñez',
  email: 'carla@correo.com',
  // 01:00 UTC todavía es el día anterior en Argentina.
  since: '2026-10-12T01:00:00.000Z',
};
const lucas = {
  userId: '00000000-0000-4000-8000-000000000003',
  name: 'Lucas Fernández',
  email: 'lucas@correo.com',
  since: '2026-12-07T15:00:00.000Z',
};

function setup(initial = [carla]) {
  const state = { staff: initial, lookupsRemaining: 20 };
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({
        items: [{ merchantId, name: 'Cafetería Andén', role: 'owner', active: true }],
      }),
    ),
    http.get(staffUrl, () => HttpResponse.json(state)),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup();
  // El `main` lo pone `OwnerPanelShell`.
  renderWithSession(
    <main>
      <OwnerStaffScreen merchantId={merchantId} />
    </main>,
    tab,
  );
  return { user, state };
}

async function add(user: ReturnType<typeof userEvent.setup>, email: string) {
  await user.type(await screen.findByLabelText('Email'), email);
  await user.click(screen.getByRole('button', { name: 'Agregar' }));
}

it('rn40 lista a cada empleado con su fecha de alta en hora de Argentina', async () => {
  setup();
  const row = (await screen.findByText('Carla Ibáñez')).closest('tr')!;
  expect(within(row).getByText('11/10/2026')).toBeTruthy();
  expect(screen.getByText(/Te quedan 20\./)).toBeTruthy();
});

it('rn21 agrega por email, avisa y actualiza la lista y las búsquedas', async () => {
  const { user, state } = setup();
  server.use(
    http.post(staffUrl, async ({ request }) => {
      expect(await request.json()).toEqual({ email: 'lucas@correo.com' });
      state.staff = [carla, lucas];
      state.lookupsRemaining = 19;
      return HttpResponse.json(lucas, { status: 201 });
    }),
  );
  await add(user, 'Lucas@Correo.com');
  expect(await screen.findByText('Agregaste a Lucas Fernández como empleado')).toBeTruthy();
  expect(screen.getByText(/Ya puede abrir el Modo caja de Cafetería Andén\./)).toBeTruthy();
  expect(await screen.findByText(/Te quedan 19\./)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Quitar a Lucas Fernández' })).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('');
});

it.each([
  [404, 'staff_account_unavailable', 'No hay una cuenta verificada con ese email'],
  [409, 'merchant_membership_exists', 'Esta cuenta ya es miembro del comercio'],
])('rn21 muestra debajo del campo el rechazo %s (%s)', async (status, code, message) => {
  const { user, state } = setup();
  server.use(
    http.post(staffUrl, () => {
      state.lookupsRemaining = 17;
      return problem(status, code);
    }),
  );
  await add(user, 'juli@correo.com');
  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
  expect(await screen.findByText(/Te quedan 17\./)).toBeTruthy();
});

it('no gasta una búsqueda con un email mal escrito', async () => {
  const post = vi.fn(() => new HttpResponse(null, { status: 500 }));
  const { user } = setup();
  server.use(http.post(staffUrl, post));
  await add(user, 'sin-arroba');
  expect(await screen.findByText('Ingresá un email válido')).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
});

it('rn21 quita a un empleado solo después de confirmar', async () => {
  const { user, state } = setup();
  const remove = vi.fn(() => {
    state.staff = [];
    return new HttpResponse(null, { status: 204 });
  });
  server.use(http.delete(`${staffUrl}/${carla.userId}`, remove));
  const trigger = await screen.findByRole('button', { name: 'Quitar a Carla Ibáñez' });
  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(remove).not.toHaveBeenCalled();

  await user.click(trigger);
  const dialog = screen.getByRole('dialog', { name: '¿Quitar a Carla Ibáñez?' });
  expect(within(dialog).getByText(/Los sellos que sumó siguen valiendo\./)).toBeTruthy();
  await user.click(within(dialog).getByRole('button', { name: 'Quitar empleado' }));
  expect(await screen.findByText('Todavía no agregaste empleados.')).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(remove).toHaveBeenCalledOnce();
});

it('no tiene violaciones de accesibilidad en la lista ni en el diálogo', async () => {
  const { user } = setup();
  await screen.findByText('Carla Ibáñez');
  await expectNoAxeViolations(document.body);
  await user.click(screen.getByRole('button', { name: 'Quitar a Carla Ibáñez' }));
  await expectNoAxeViolations(document.body);
}, 15_000);
