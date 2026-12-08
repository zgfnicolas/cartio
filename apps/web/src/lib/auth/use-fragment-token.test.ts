import { renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { parseFragmentToken, useFragmentToken } from './use-fragment-token';

const validToken = 'Ab3_-'.repeat(8) + 'xyz';

afterEach(() => {
  history.replaceState(null, '', '/');
});

describe('parseFragmentToken', () => {
  it.each([
    [`#token=${validToken}`, { status: 'valid', token: validToken }],
    [`#otra=1&token=${validToken}`, { status: 'valid', token: validToken }],
    ['#token=corto', { status: 'invalid' }],
    [`#token=${validToken}!`, { status: 'invalid' }],
    ['#token=', { status: 'invalid' }],
    ['', { status: 'absent' }],
    ['#contenido', { status: 'absent' }],
  ])('%j da %j', (hash, expected) => {
    expect(parseFragmentToken(hash)).toEqual(expected);
  });
});

describe('useFragmentToken', () => {
  it('lee el token y borra el fragmento, conservando path, query y el estado del historial', () => {
    history.replaceState(
      { deNext: true },
      '',
      `/recuperar-contrasena?origen=mail#token=${validToken}`,
    );

    const { result } = renderHook(() => useFragmentToken());

    expect(result.current).toEqual({ status: 'valid', token: validToken });
    expect(location.hash).toBe('');
    expect(`${location.pathname}${location.search}`).toBe('/recuperar-contrasena?origen=mail');
    expect(history.state).toEqual({ deNext: true });
  });

  it('un token con forma inválida da invalid y también se borra', () => {
    history.replaceState(null, '', '/recuperar-contrasena#token=no-sirve');

    const { result } = renderHook(() => useFragmentToken());

    expect(result.current).toEqual({ status: 'invalid' });
    expect(location.hash).toBe('');
  });

  it('sin token da absent y no toca la URL', () => {
    history.replaceState(null, '', '/recuperar-contrasena#contenido');

    const { result } = renderHook(() => useFragmentToken());

    expect(result.current).toEqual({ status: 'absent' });
    expect(location.hash).toBe('#contenido');
  });

  it('en Strict Mode conserva el token aunque el efecto corra dos veces', () => {
    history.replaceState(null, '', `/recuperar-contrasena#token=${validToken}`);

    const { result, rerender } = renderHook(() => useFragmentToken(), { wrapper: StrictMode });
    rerender();

    expect(result.current).toEqual({ status: 'valid', token: validToken });
    expect(location.hash).toBe('');
  });
});
