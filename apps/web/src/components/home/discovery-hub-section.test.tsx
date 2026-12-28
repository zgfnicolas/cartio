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
  it('cambia entre Comercios y Platos preservando ?view=map en la URL', async () => {
    currentParams = new URLSearchParams('view=map');
    const user = userEvent.setup();
    const { container } = renderWithQuery(<DiscoveryHubSection />);

    const modeTabs = screen.getByRole('tablist', { name: 'Tipo de búsqueda' });
    await user.click(within(modeTabs).getByRole('tab', { name: 'Platos' }));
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
