import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations } from '../../../test/axe';
import { createTab, renderWithSession } from '../../../test/session';
import { ReviewForm } from './review-form';

const visitId = '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f';

describe('ReviewForm', () => {
  it('permite recorrer los tres pasos y mantiene visibles los detalles opcionales', async () => {
    const user = userEvent.setup();
    const { container } = renderWithSession(
      <ReviewForm
        visitId={visitId}
        menuItems={[{ id: '11111111-1111-4111-8111-111111111111', name: 'Empanada' }]}
      />,
      createTab(),
    );
    screen.getByRole('heading', { name: 'Puntuá tu visita' });
    expect(screen.getByRole('option', { name: 'Empanada' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    screen.getByRole('heading', { name: 'Sumá detalles si querés' });
    const details = screen.getByRole('region', { name: 'Detalles opcionales' });
    within(details).getByRole('combobox', { name: 'Momento' });
    within(details).getByRole('combobox', { name: 'Modalidad' });
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    screen.getByRole('heading', { name: 'Escribí tu reseña' });
    screen.getByText('0 de 2000 caracteres (mínimo 80)');
    await expectNoAxeViolations(container);
  });
});
