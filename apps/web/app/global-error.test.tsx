import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as errorScreenModule from '@/components/error-screen';

import GlobalError from './global-error';

// Arma su propio `<html>`, que no se puede montar dentro del contenedor de Testing Library: se
// revisa el HTML. La pantalla en sí (clic y accesibilidad) la cubre `error-screen.test.tsx`.
describe('error del layout raíz', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('arma su documento en español con la pantalla de Cartio y sin el mensaje técnico', () => {
    const html = renderToStaticMarkup(
      <GlobalError error={new Error('detalle interno')} retry={vi.fn()} />,
    );
    const doc = new DOMParser().parseFromString(html, 'text/html');

    expect(doc.documentElement.lang).toBe('es-AR');
    expect(doc.querySelector('body main h1')?.textContent).toBe('Algo salió mal');
    expect(doc.querySelector('body main button')?.textContent).toBe('Reintentar');
    expect(html).not.toContain('detalle interno');
  });

  it('"Reintentar" usa retry de Next', () => {
    const errorScreen = vi.spyOn(errorScreenModule, 'ErrorScreen').mockReturnValue(<></>);
    const retry = vi.fn();

    renderToStaticMarkup(<GlobalError error={new Error('detalle interno')} retry={retry} />);

    expect(errorScreen).toHaveBeenCalledOnce();
    expect(errorScreen.mock.calls[0]?.[0]).toEqual({ onRetry: retry });
  });
});
