'use client';

import { getNonce, setNonce } from 'get-nonce';
import { useEffect } from 'react';

/**
 * Le pasa a las librerías de Radix el nonce de la CSP del pedido. El diálogo traba el scroll de
 * fondo con `react-remove-scroll`, que inserta un `<style>` en el `<head>` y lee el nonce de
 * `get-nonce`. Sin esto la CSP de producción (`style-src 'nonce-…'`, sin `'unsafe-inline'`) lo
 * bloquea; la de desarrollo lo deja pasar igual, con `'unsafe-inline'` (#185).
 * Se monta una vez en `app/layout.tsx` con el nonce que el proxy deja en `x-nonce`.
 *
 * Fija el nonce una sola vez: el del documento no cambia, pero el proxy genera uno nuevo en cada
 * pedido, también en los de React Server Components (`router.refresh()`). Pisarlo dejaría el de un
 * pedido que no es el de la CSP del documento.
 */
export function StyleNonce({ nonce }: { nonce: string | null | undefined }) {
  useEffect(() => {
    if (nonce && !getNonce()) setNonce(nonce);
  }, [nonce]);

  return null;
}
