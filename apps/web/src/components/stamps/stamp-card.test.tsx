import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { StampCardItem } from '@/lib/stamps/format-stamp-dates';

import { expectNoAxeViolations } from '../../../test/axe';
import { StampCard } from './stamp-card';

function makeCard(overrides: Partial<StampCardItem> = {}): StampCardItem {
  return {
    merchant: { id: '00000000-0000-4000-8000-000000000001', name: 'Cafetería Andén', active: true },
    balance: 5,
    nextExpirationAt: '2027-06-02T15:00:00.000Z',
    rewards: [
      {
        id: '00000000-0000-4000-8000-000000000011',
        name: 'Café con leche',
        stampCost: 8,
        stampsNeeded: 3,
      },
    ],
    ...overrides,
  };
}

describe('StampCard', () => {
  it('rn06 rn26 rn40 rnf05 muestra saldo, faltante, vencimiento en hora de Argentina y otras recompensas con axe', async () => {
    const card = makeCard({
      nextExpirationAt: '2027-03-12T01:30:00.000Z',
      rewards: [
        {
          id: '00000000-0000-4000-8000-000000000011',
          name: 'Café con leche',
          stampCost: 8,
          stampsNeeded: 3,
        },
        {
          id: '00000000-0000-4000-8000-000000000012',
          name: 'Medialunas de manteca x3',
          stampCost: 10,
          stampsNeeded: 5,
        },
      ],
    });

    const { container } = render(<StampCard card={card} />);

    screen.getByRole('article', { name: 'Cartón de sellos de Cafetería Andén: 5 de 8' });
    screen.getByText('5/8');
    screen.getByText('Te faltan 3 sellos');
    expect(container.textContent).toContain('El sello más próximo vence el 11');
    expect(container.textContent).not.toContain('12 mar');
    screen.getByText('Otras recompensas');
    screen.getByText('Medialunas de manteca x3');
    screen.getByText('Te faltan 5 sellos');

    await expectNoAxeViolations(container);
  });

  it('usa grillas de 4, 5 y 6 columnas hasta 12 sellos y barra de progreso desde 13, acotando excedente de saldo', async () => {
    const cases = [
      { stampCost: 8, expectedGrid: 'grid-cols-4' },
      { stampCost: 10, expectedGrid: 'grid-cols-5' },
      { stampCost: 12, expectedGrid: 'grid-cols-6' },
    ] as const;

    for (const { stampCost, expectedGrid } of cases) {
      const { container, unmount } = render(
        <StampCard
          card={makeCard({
            balance: 3,
            rewards: [
              {
                id: '00000000-0000-4000-8000-000000000011',
                name: 'Premio',
                stampCost,
                stampsNeeded: stampCost - 3,
              },
            ],
          })}
        />,
      );
      const grid = container.querySelector('.grid');
      expect(grid?.className).toContain(expectedGrid);
      expect(grid?.children).toHaveLength(stampCost);
      unmount();
    }

    // Borde 13 sellos (> MAX_VISUAL_SLOTS) con saldo excedente (15 > 13) → progressbar al 100 % y saldo real visible.
    const { container } = render(
      <StampCard
        card={makeCard({
          balance: 15,
          rewards: [
            {
              id: '00000000-0000-4000-8000-000000000011',
              name: 'Cena para dos',
              stampCost: 13,
              stampsNeeded: 0,
            },
          ],
        })}
      />,
    );

    screen.getByText('Recompensa lista');
    expect(screen.getAllByText('15/13').length).toBeGreaterThanOrEqual(1);
    const progress = screen.getByRole('progressbar', { name: 'Progreso de Cafetería Andén' });
    expect(progress.getAttribute('aria-valuenow')).toBe('13');
    expect(progress.getAttribute('aria-valuemax')).toBe('13');
    await expectNoAxeViolations(container);
  });

  it('rn26 prioriza la primera recompensa pendiente y mantiene "Recompensa lista" en las ya alcanzadas', async () => {
    const card = makeCard({
      balance: 7,
      rewards: [
        // Llegan desordenadas a propósito para verificar ordenamiento defensivo.
        {
          id: '00000000-0000-4000-8000-000000000012',
          name: 'Medialunas x3',
          stampCost: 8,
          stampsNeeded: 1,
        },
        {
          id: '00000000-0000-4000-8000-000000000011',
          name: 'Café espresso',
          stampCost: 5,
          stampsNeeded: 0,
        },
      ],
    });

    const { container } = render(<StampCard card={card} />);

    // La grilla principal apunta a la primera pendiente (8 sellos → 7/8, falta 1 sello).
    screen.getByRole('article', { name: 'Cartón de sellos de Cafetería Andén: 7 de 8' });
    screen.getByText('7/8');
    screen.getByText('Te falta 1 sello');
    // Tanto el encabezado como "Otras recompensas" indican que el espresso ya se puede canjear.
    expect(screen.getAllByText('Recompensa lista')).toHaveLength(2);
    screen.getByText('Café espresso');

    await expectNoAxeViolations(container);
  });

  it('rn26 muestra todas las recompensas listas cuando el saldo supera todas y usa singular con 1 sello', async () => {
    const single = render(
      <StampCard
        card={makeCard({
          balance: 1,
          rewards: [],
        })}
      />,
    );
    screen.getByRole('article', { name: 'Cartón de sellos de Cafetería Andén: 1 sello' });
    expect(single.container.textContent).toContain('Tenés 1 sello vigente.');
    single.unmount();

    const allReady = render(
      <StampCard
        card={makeCard({
          balance: 12,
          rewards: [
            {
              id: '00000000-0000-4000-8000-000000000011',
              name: 'Café',
              stampCost: 1,
              stampsNeeded: 0,
            },
            {
              id: '00000000-0000-4000-8000-000000000012',
              name: 'Desayuno completo',
              stampCost: 10,
              stampsNeeded: 0,
            },
          ],
        })}
      />,
    );
    expect(allReady.container.textContent).toContain('por 1 sello');
    screen.getByText('12/1');
    screen.getByText('Completaste el cartón');
    expect(screen.getAllByText('Recompensa lista')).toHaveLength(2);
    await expectNoAxeViolations(allReady.container);
  });

  it('rn24 muestra el cartón de un comercio desactivado con saldo visible, aviso y sin badge Recompensa lista', async () => {
    const inactiveCard = makeCard({
      merchant: {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Pizzería Cerrada',
        active: false,
      },
      balance: 8,
      rewards: [
        {
          id: '00000000-0000-4000-8000-000000000011',
          name: 'Pizza muzzarella',
          stampCost: 8,
          stampsNeeded: 0,
        },
        {
          id: '00000000-0000-4000-8000-000000000012',
          name: 'Fainá',
          stampCost: 4,
          stampsNeeded: 0,
        },
      ],
    });

    const { container } = render(<StampCard card={inactiveCard} />);

    screen.getByText('Desactivado');
    screen.getByText('8/4');
    screen.getByText('Tenés sellos suficientes');
    screen.getByText('Saldo suficiente');
    screen.getByText('Comercio desactivado.');
    expect(screen.queryByText('Recompensa lista')).toBeNull();

    await expectNoAxeViolations(container);
  });

  it('muestra saldo cero con recompensas activas y sin recompensas activas sin romper el cartón', async () => {
    const zeroWithReward = render(
      <StampCard
        card={makeCard({
          balance: 0,
          nextExpirationAt: null,
          rewards: [
            {
              id: '00000000-0000-4000-8000-000000000011',
              name: 'Café con leche',
              stampCost: 8,
              stampsNeeded: 8,
            },
          ],
        })}
      />,
    );
    screen.getByText('0/8');
    screen.getByText('Te faltan 8 sellos');
    screen.getByText('No tenés sellos vigentes en este comercio.');
    await expectNoAxeViolations(zeroWithReward.container);
    zeroWithReward.unmount();

    const zeroNoRewards = render(
      <StampCard
        card={makeCard({
          balance: 0,
          nextExpirationAt: null,
          rewards: [],
        })}
      />,
    );
    screen.getByRole('article', { name: 'Cartón de sellos de Cafetería Andén: 0 sellos' });
    expect(zeroNoRewards.container.textContent).toContain('Tenés 0 sellos vigentes.');
    screen.getByText('Este comercio todavía no tiene recompensas activas.');
    screen.getByText('No tenés sellos vigentes en este comercio.');
    await expectNoAxeViolations(zeroNoRewards.container);
  });
});
