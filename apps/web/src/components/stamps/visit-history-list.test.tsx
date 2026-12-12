import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { CustomerVisitHistoryItem } from '@/lib/stamps/use-visit-history';

import { expectNoAxeViolations } from '../../../test/axe';
import { VisitHistoryList } from './visit-history-list';

const sampleItems: CustomerVisitHistoryItem[] = [
  {
    visitId: '00000000-0000-4000-8000-000000000001',
    createdAt: '2026-12-05T02:15:00.000Z',
    businessDate: '2026-12-04',
    voided: false,
    merchant: { id: '00000000-0000-4000-8000-000000000010', name: 'Cafetería Andén' },
  },
  {
    visitId: '00000000-0000-4000-8000-000000000002',
    createdAt: '2026-12-03T15:00:00.000Z',
    businessDate: '2026-12-03',
    voided: true,
    merchant: { id: '00000000-0000-4000-8000-000000000011', name: 'Pizzería Sur' },
  },
];

describe('VisitHistoryList', () => {
  it('rn25 rn40 rnf05 muestra visitas vigentes y anuladas tachadas (nombre y fecha), con carga y error de paginación', async () => {
    const onLoadMore = vi.fn();
    const { container, rerender } = render(
      <VisitHistoryList
        items={sampleItems}
        hasNextPage
        isFetchingNextPage={false}
        nextPageError={null}
        onLoadMore={onLoadMore}
      />,
    );

    const list = screen.getByRole('list', { name: 'Historial de visitas' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);

    // Visita vigente en hora de Argentina (4 dic · 23:15).
    within(rows[0]!).getByText('Cafetería Andén');
    within(rows[0]!).getByText('+1 sello');
    expect(rows[0]!.textContent).toContain('4');
    expect(rows[0]!.textContent).toContain('23:15');

    // Visita anulada con comercio y fecha tachados, badge y texto explícito.
    const voidedMerchant = within(rows[1]!).getByText('Pizzería Sur');
    const voidedDate = rows[1]!.querySelectorAll('p')[1];
    expect(voidedMerchant.className).toContain('line-through');
    expect(voidedDate?.className).toContain('line-through');
    within(rows[1]!).getByText('Anulada');
    within(rows[1]!).getByText('Anulada por el comercio');
    expect(within(rows[1]!).queryByText('+1 sello')).toBeNull();

    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'Cargar más visitas' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);

    // Estado cargando página siguiente.
    rerender(
      <VisitHistoryList
        items={sampleItems}
        hasNextPage
        isFetchingNextPage
        nextPageError={null}
        onLoadMore={onLoadMore}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Cargar más visitas' }).getAttribute('aria-busy'),
    ).toBe('true');

    // Error al cargar página siguiente: conserva las filas y muestra el banner en role="alert".
    rerender(
      <VisitHistoryList
        items={sampleItems}
        hasNextPage
        isFetchingNextPage={false}
        nextPageError="Algo salió mal de nuestro lado. Probá de nuevo en un momento"
        onLoadMore={onLoadMore}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('No pudimos cargar más visitas.');
    expect(alert.textContent).toContain('Algo salió mal de nuestro lado.');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    await expectNoAxeViolations(container);
  });

  it('rnf05 muestra estado vacío con accesos a /escanear y /mi-qr de al menos 44 px y pasa axe', async () => {
    const { container } = render(
      <VisitHistoryList
        items={[]}
        hasNextPage={false}
        isFetchingNextPage={false}
        nextPageError={null}
        onLoadMore={vi.fn()}
      />,
    );

    screen.getByRole('heading', { level: 2, name: 'Todavía no tenés visitas' });
    expect(
      screen.getByRole('link', { name: 'Escanear QR del comercio' }).getAttribute('href'),
    ).toBe('/escanear');
    const qrLink = screen.getByRole('link', { name: 'O mostrá tu QR en la caja' });
    expect(qrLink.getAttribute('href')).toBe('/mi-qr');
    expect(qrLink.className).toContain('min-h-11');

    await expectNoAxeViolations(container);
  });
});
