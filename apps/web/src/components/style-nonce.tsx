'use client';

import { setNonce } from 'get-nonce';
import { useEffect } from 'react';

/**
 * Le pasa a las librerías de Radix el nonce de la CSP del pedido. El diálogo traba el scroll de
 * fondo con `react-remove-scroll`, que inserta un `<style>` en el `<head>` y lee el nonce de
 * `get-nonce`. Sin esto la CSP (`style-src 'nonce-…'`, sin `'unsafe-inline'`) lo bloquea.
 * Se monta una vez en `app/layout.tsx` con el nonce que el proxy deja en `x-nonce`.
 */
export function StyleNonce({ nonce }: { nonce: string | null | undefined }) {
  useEffect(() => {
    if (nonce) setNonce(nonce);
  }, [nonce]);

  return null;
}
