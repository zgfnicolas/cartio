import { screen } from '@testing-library/react';
import { afterEach, describe, it } from 'vitest';

import { flushSession, renderWithSession } from '../test/session';
import HomePage from './page';

afterEach(() => {
  localStorage.clear();
});

describe('inicio', () => {
  it('muestra el logotipo en minúscula como título principal', async () => {
    renderWithSession(<HomePage />);
    // getByRole falla si no encuentra exactamente un título así.
    screen.getByRole('heading', { level: 1, name: 'cartio' });
    await flushSession();
  });

  it('sin sesión ofrece ingresar', async () => {
    renderWithSession(<HomePage />);

    await screen.findByRole('link', { name: 'Ingresar' });
  });
});
