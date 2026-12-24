import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { AssistantMemorySection } from './assistant-memory-section';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/perfil',
}));

const VEGAN_ID = '11111111-1111-4111-8111-111111111111';
const PEANUT_ID = '22222222-2222-4222-8222-222222222222';

const base = {
  kind: 'preference',
  source: 'explicit',
  status: 'active',
  lastUsedAt: '2026-12-22T15:00:00.000Z',
  expiresAt: '2027-03-22T15:00:00.000Z',
} as const;
const vegan = { ...base, id: VEGAN_ID, key: 'diet', value: 'vegan', label: 'sos vegano' } as const;
const peanut = {
  ...base,
  id: PEANUT_ID,
  key: 'avoid',
  value: 'maní',
  label: 'evitás maní',
  source: 'inferred',
  status: 'pending',
} as const;

function render() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return renderWithSession(<AssistantMemorySection />, tab);
}

const timeout = { timeout: 15_000 };

describe('<AssistantMemorySection /> (RN-43, HU-28)', timeout, () => {
  it('rn43 apagada por defecto: explica qué guarda, la Ley 25.326 y cómo borrarlo', async () => {
    server.use(
      http.get(apiUrl('/assistant/memories'), () =>
        HttpResponse.json({ enabled: false, memories: [] }),
      ),
    );
    const { container } = render();

    const toggle = await screen.findByRole('switch', {
      name: 'Que el asistente recuerde mis preferencias',
    });

    expect(toggle.getAttribute('aria-checked')).toBe('false');
    const consent = document.getElementById('assistant-memory-consent')?.textContent ?? '';
    expect(consent).toContain('Ley 25.326');
    expect(consent).toContain('datos sensibles');
    expect(consent).toContain('borrarlo');
    expect(toggle.getAttribute('aria-describedby')).toBe('assistant-memory-consent');
    expect(screen.getByText('La memoria está apagada: el asistente no guarda nada.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Borrar todo' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rn43 activar manda { enabled: true } y muestra que todavía no recuerda nada', async () => {
    let body: unknown;
    server.use(
      http.get(apiUrl('/assistant/memories'), () =>
        HttpResponse.json({ enabled: false, memories: [] }),
      ),
      http.put(apiUrl('/assistant/memories/settings'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ enabled: true, memories: [] });
      }),
    );
    render();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('switch'));

    expect(await screen.findByText(/Todavía no recuerda nada/)).toBeTruthy();
    expect(body).toEqual({ enabled: true });
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true');
  });

  it('rn43 lista lo que recuerda, marca lo pendiente y borra una preferencia', async () => {
    let deleted = '';
    server.use(
      http.get(apiUrl('/assistant/memories'), () =>
        HttpResponse.json({ enabled: true, memories: [vegan, peanut] }),
      ),
      http.delete(apiUrl(`/assistant/memories/${VEGAN_ID}`), ({ request }) => {
        deleted = new URL(request.url).pathname;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { container } = render();
    const user = userEvent.setup();

    const list = await screen.findByRole('list', {
      name: 'Preferencias que recuerda el asistente',
    });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('Sos vegano')).toBeTruthy();
    expect(within(rows[0]!).getByText('Lo dijiste vos.')).toBeTruthy();
    expect(within(rows[1]!).getByText('Pendiente')).toBeTruthy();
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Borrar: sos vegano' }));

    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    expect(deleted).toBe(`/api/v1/assistant/memories/${VEGAN_ID}`);
    expect(screen.queryByText('Sos vegano')).toBeNull();
  });

  it('rn43 apagar con preferencias guardadas pide confirmar y después borra todo', async () => {
    let puts = 0;
    server.use(
      http.get(apiUrl('/assistant/memories'), () =>
        HttpResponse.json({ enabled: true, memories: [vegan] }),
      ),
      http.put(apiUrl('/assistant/memories/settings'), () => {
        puts += 1;
        return HttpResponse.json({ enabled: false, memories: [] });
      }),
    );
    render();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('switch'));

    const dialog = await screen.findByRole('dialog', { name: '¿Apagar la memoria?' });
    expect(within(dialog).getByText(/se borran todas tus preferencias/)).toBeTruthy();
    // Cancelar no apaga nada.
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(puts).toBe(0);

    await user.click(screen.getByRole('switch'));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Apagar y borrar' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(puts).toBe(1);
    expect(
      await screen.findByText('La memoria está apagada: el asistente no guarda nada.'),
    ).toBeTruthy();
  });

  it('rn43 "Borrar todo" confirma y deja la memoria activada', async () => {
    let deleted = false;
    server.use(
      http.get(apiUrl('/assistant/memories'), () =>
        HttpResponse.json({ enabled: true, memories: [vegan, peanut] }),
      ),
      http.delete(apiUrl('/assistant/memories'), () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    render();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Borrar todo' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Borrar todo lo que recuerda?' });
    await user.click(within(dialog).getByRole('button', { name: 'Borrar todo' }));

    expect(await screen.findByText(/Todavía no recuerda nada/)).toBeTruthy();
    expect(deleted).toBe(true);
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true');
  });

  describe('datos libres (#328)', () => {
    const FACT_ID = '33333333-3333-4333-8333-333333333333';
    const fact = {
      id: FACT_ID,
      text: 'Evita los lugares ruidosos',
      source: 'explicit',
      status: 'active',
      lastUsedAt: '2026-12-22T15:00:00.000Z',
      expiresAt: '2027-06-20T15:00:00.000Z',
    } as const;

    it('rn43 lista "Otras cosas que recuerdo" con su texto y borra uno', async () => {
      let deleted = '';
      server.use(
        http.get(apiUrl('/assistant/memories'), () =>
          HttpResponse.json({ enabled: true, memories: [vegan], facts: [fact] }),
        ),
        http.delete(apiUrl(`/assistant/memories/${FACT_ID}`), ({ request }) => {
          deleted = new URL(request.url).pathname;
          return new HttpResponse(null, { status: 204 });
        }),
      );
      const { container } = render();
      const user = userEvent.setup();

      expect(await screen.findByRole('heading', { name: 'Otras cosas que recuerdo' })).toBeTruthy();
      const list = screen.getByRole('list', { name: 'Otras cosas que recuerdo' });
      expect(within(list).getByText('Evita los lugares ruidosos')).toBeTruthy();
      expect(within(list).getByText('Lo dijiste vos.')).toBeTruthy();
      await expectNoAxeViolations(container);

      await user.click(screen.getByRole('button', { name: 'Borrar: Evita los lugares ruidosos' }));

      await waitFor(() =>
        expect(screen.queryByRole('heading', { name: 'Otras cosas que recuerdo' })).toBeNull(),
      );
      expect(deleted).toBe(`/api/v1/assistant/memories/${FACT_ID}`);
      // La preferencia con clave sigue ahí.
      expect(screen.getByText('Sos vegano')).toBeTruthy();
    });

    it('rn43 con solo datos libres no dice que no recuerda nada, y apagar pide confirmar', async () => {
      server.use(
        http.get(apiUrl('/assistant/memories'), () =>
          HttpResponse.json({ enabled: true, memories: [], facts: [fact] }),
        ),
      );
      render();
      const user = userEvent.setup();

      await screen.findByRole('heading', { name: 'Otras cosas que recuerdo' });
      expect(screen.queryByText(/Todavía no recuerda nada/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Borrar todo' })).toBeTruthy();

      await user.click(screen.getByRole('switch'));

      expect(await screen.findByRole('dialog', { name: '¿Apagar la memoria?' })).toBeTruthy();
    });

    it('rn43 un dato deducido y pendiente se marca como tal', async () => {
      server.use(
        http.get(apiUrl('/assistant/memories'), () =>
          HttpResponse.json({
            enabled: true,
            memories: [],
            facts: [{ ...fact, source: 'inferred', status: 'pending' }],
          }),
        ),
      );
      render();

      const list = await screen.findByRole('list', { name: 'Otras cosas que recuerdo' });
      expect(within(list).getByText('Pendiente')).toBeTruthy();
    });

    it('rn43 el consentimiento explica que también guarda frases sobre los gustos', async () => {
      server.use(
        http.get(apiUrl('/assistant/memories'), () =>
          HttpResponse.json({ enabled: false, memories: [] }),
        ),
      );
      render();

      await screen.findByRole('switch');
      expect(document.getElementById('assistant-memory-consent')?.textContent).toContain(
        'frases sobre tus gustos',
      );
    });
  });

  it('rn43 si no se puede leer, avisa y deja reintentar', async () => {
    let calls = 0;
    server.use(
      http.get(apiUrl('/assistant/memories'), () => {
        calls += 1;
        return calls === 1
          ? problem(500, 'internal_error')
          : HttpResponse.json({ enabled: false, memories: [] });
      }),
    );
    render();
    const user = userEvent.setup();

    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('switch')).toBeTruthy();
  });
});
