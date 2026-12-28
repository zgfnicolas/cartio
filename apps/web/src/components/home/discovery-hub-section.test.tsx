import {
  merchantCategoryLeadersResponseSchema,
  merchantListResponseSchema,
  publicMenuItemCatalogResponseSchema,
} from '@cartio/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, renderWithSession } from '../../../test/session';
import { DiscoveryHubSection } from './discovery-hub-section';

const pushMock = vi.fn();
let currentParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useSearchParams: () => currentParams,
  useRouter: () => ({ push: pushMock }),
}));

vi.mock('@/components/merchants/merchant-map', () => ({
  MerchantMap: () => <section aria-label="Mapa de comercios" />,
}));

function renderWithQuery(ui: ReactNode) {
  return renderWithSession(ui);
}

beforeEach(() => {
  pushMock.mockReset();
  currentParams = new URLSearchParams();
  server.use(
    http.get(apiUrl('/merchants/category-leaders'), () =>
      HttpResponse.json(
        merchantCategoryLeadersResponseSchema.parse({
          categories: [{ slug: 'cafe', name: 'Cafetería', activeCount: 1, openCount: 1 }],
          leaders: [],
          stampsPodium: [],
        }),
      ),
    ),
    http.get(apiUrl('/merchants'), () =>
      HttpResponse.json(merchantListResponseSchema.parse({ items: [], nextCursor: null })),
    ),
    http.get(apiUrl('/menu-items'), () =>
      HttpResponse.json(publicMenuItemCatalogResponseSchema.parse({ items: [], nextCursor: null })),
    ),
  );
});

describe('DiscoveryHubSection', () => {
  it('muestra "Explorá tu zona" y el desplegable de Comercios para alternar entre lista y mapa', async () => {
    const user = userEvent.setup();
    const { container } = renderWithQuery(<DiscoveryHubSection />);

    screen.getByRole('heading', { level: 2, name: 'Explorá tu zona' });
    expect(screen.queryByRole('tablist', { name: 'Vista de comercios' })).toBeNull();

    const modeGroup = screen.getByRole('group', { name: 'Tipo de búsqueda' });
    const merchantsBtn = within(modeGroup).getByRole('button', { name: /Comercios/ });
    expect(merchantsBtn.getAttribute('aria-expanded')).toBe('false');
    expect(merchantsBtn.getAttribute('aria-haspopup')).toBeNull();

    await user.click(merchantsBtn);
    expect(merchantsBtn.getAttribute('aria-expanded')).toBe('true');

    await user.click(within(modeGroup).getByRole('button', { name: 'Ver en mapa' }));
    expect(pushMock).toHaveBeenCalledWith('/?view=map', { scroll: false });
    expect(merchantsBtn.getAttribute('aria-expanded')).toBe('false');
    expect(within(modeGroup).queryByRole('button', { name: 'Ver en mapa' })).toBeNull();

    // Navegación con teclado (ArrowDown/ArrowUp) y cierre con Escape desde una opción.
    await user.click(merchantsBtn);
    const listOpt = within(modeGroup).getByRole('button', { name: 'Ver en lista' });
    const mapOpt = within(modeGroup).getByRole('button', { name: 'Ver en mapa' });
    listOpt.focus();
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(mapOpt);
    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(listOpt);
    await user.keyboard('{Escape}');
    expect(merchantsBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(merchantsBtn);

    // Cierre al hacer pointerdown afuera del desplegable.
    await user.click(merchantsBtn);
    expect(merchantsBtn.getAttribute('aria-expanded')).toBe('true');
    await user.pointer({ target: document.body, keys: '[MouseLeft]' });
    expect(merchantsBtn.getAttribute('aria-expanded')).toBe('false');

    await expectNoAxeViolations(container);
  });

  it('al volver a lista desde mapa preserva el filtro q y oculta el sufijo de vista en modo Platos', async () => {
    currentParams = new URLSearchParams('view=map&q=fogon');
    const user = userEvent.setup();
    renderWithQuery(<DiscoveryHubSection />);

    const modeGroup = screen.getByRole('group', { name: 'Tipo de búsqueda' });
    const merchantsBtn = within(modeGroup).getByRole('button', { name: /Comercios · Mapa/ });
    await user.click(merchantsBtn);
    await user.click(within(modeGroup).getByRole('button', { name: 'Ver en lista' }));
    expect(pushMock).toHaveBeenCalledWith('/?q=fogon', { scroll: false });

    currentParams = new URLSearchParams('mode=platos&view=map');
    const { container } = renderWithQuery(<DiscoveryHubSection />);
    const platosGroup = within(container).getByRole('group', { name: 'Tipo de búsqueda' });
    const inactiveMerchants = within(platosGroup).getByRole('button', { name: 'Comercios' });
    expect(inactiveMerchants.textContent).toBe('Comercios');
  });

  it('cambia entre Comercios y Platos preservando ?view=map en la URL', async () => {
    currentParams = new URLSearchParams('view=map');
    const user = userEvent.setup();
    const { container } = renderWithQuery(<DiscoveryHubSection />);

    const modeGroup = screen.getByRole('group', { name: 'Tipo de búsqueda' });
    await user.click(within(modeGroup).getByRole('button', { name: 'Platos' }));
    expect(pushMock).toHaveBeenCalledWith('/?view=map&mode=platos', { scroll: false });

    await expectNoAxeViolations(container);
  });

  it('cuando la API de categorías falla usa las categorías por defecto', async () => {
    server.use(
      http.get(apiUrl('/merchants/category-leaders'), () =>
        HttpResponse.json({ title: 'error' }, { status: 500 }),
      ),
    );

    renderWithQuery(<DiscoveryHubSection />);
    await screen.findByRole('button', { name: 'Restaurante' });
    screen.getByRole('button', { name: 'Cafetería' });
    screen.getByRole('button', { name: 'Panadería' });
  });
});
