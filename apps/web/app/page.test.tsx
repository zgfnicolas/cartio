import { render, screen } from '@testing-library/react';
import { describe, it } from 'vitest';

import HomePage from './page';

describe('inicio', () => {
  it('muestra el logotipo en minúscula como título principal', () => {
    render(<HomePage />);
    // getByRole falla si no encuentra exactamente un título así.
    screen.getByRole('heading', { level: 1, name: 'cartio' });
  });
});
