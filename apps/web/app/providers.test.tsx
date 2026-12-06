import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/api-error';

import { createQueryClient, Providers } from './providers';

describe('Providers', () => {
  it('muestra a los hijos y monta el aviso de servidor lento una vez', () => {
    render(
      <Providers>
        <p>contenido</p>
      </Providers>,
    );

    screen.getByText('contenido');
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });
});

describe('createQueryClient', () => {
  const { queries, mutations } = createQueryClient().getDefaultOptions();

  it('una query no reintenta un ApiError: el cliente ya reintentó lo reintentable', () => {
    const retry = queries?.retry;
    if (typeof retry !== 'function') throw new Error('retry de queries tiene que ser una función');

    expect(retry(0, new ApiError(503, 'server_waking'))).toBe(false);
    expect(retry(0, new ApiError(404, 'not_found'))).toBe(false);
  });

  it('una query sí reintenta otros errores, hasta 3 veces', () => {
    const retry = queries?.retry;
    if (typeof retry !== 'function') throw new Error('retry de queries tiene que ser una función');

    expect(retry(0, new TypeError('falló'))).toBe(true);
    expect(retry(2, new TypeError('falló'))).toBe(true);
    expect(retry(3, new TypeError('falló'))).toBe(false);
  });

  it('una mutation no reintenta', () => {
    expect(mutations?.retry).toBe(false);
  });
});
