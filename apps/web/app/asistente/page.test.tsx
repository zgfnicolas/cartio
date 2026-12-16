import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AssistantProvider, useAssistant } from '@/components/assistant/assistant-provider';

import { createTab, renderWithSession } from '../../test/session';
import AssistantPage, { metadata } from './page';

const navigation = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => navigation }));

function PanelState() {
  const { open } = useAssistant();
  return <p>{open ? 'Panel abierto' : 'Panel cerrado'}</p>;
}

afterEach(() => {
  navigation.replace.mockReset();
});

describe('/asistente', () => {
  it('tiene título propio y no se indexa', () => {
    expect(metadata.title).toBe('Asistente · Cartio');
    expect(metadata.robots).toEqual({ index: false });
  });

  it('abre el panel del asistente sobre el listado de comercios (#269)', async () => {
    renderWithSession(
      <AssistantProvider>
        <AssistantPage />
        <PanelState />
      </AssistantProvider>,
      createTab(),
    );

    expect(await screen.findByText('Panel abierto')).toBeTruthy();
    expect(navigation.replace).toHaveBeenCalledWith('/');
  });
});
