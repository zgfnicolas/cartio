import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { CONTENT_ID, SkipLink } from './skip-link';

it('rnf05 es el primer Tab y lleva el foco al main de la pantalla', async () => {
  const user = userEvent.setup();
  render(
    <>
      <SkipLink />
      <nav aria-label="Principal">
        <button type="button">Comercios</button>
      </nav>
      <main>Contenido</main>
    </>,
  );

  await user.tab();
  const link = screen.getByRole('link', { name: 'Saltar al contenido' });
  expect(document.activeElement).toBe(link);
  await user.keyboard('{Enter}');

  expect(document.activeElement).toBe(screen.getByRole('main'));
});

it('sin main todavía lleva al contenedor de la pantalla', async () => {
  const user = userEvent.setup();
  render(
    <>
      <SkipLink />
      <div id={CONTENT_ID}>Cargando</div>
    </>,
  );

  await user.click(screen.getByRole('link', { name: 'Saltar al contenido' }));

  expect(document.activeElement?.id).toBe(CONTENT_ID);
});
