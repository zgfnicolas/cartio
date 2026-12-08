import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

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

  it('el pie enlaza a los términos y la privacidad', async () => {
    renderWithSession(<HomePage />);

    const footer = screen.getByRole('contentinfo');
    expect(
      within(footer).getByRole('link', { name: 'Términos y privacidad' }).getAttribute('href'),
    ).toBe('/terminos-y-privacidad');
    await flushSession();
  });
});
