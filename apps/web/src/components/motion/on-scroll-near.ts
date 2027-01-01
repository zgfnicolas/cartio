import { observeNear } from '@/lib/observe-near';

/** Cuánto antes de entrar en pantalla se considera que un elemento está por verse. */
const NEAR_MARGIN = '200px';

/**
 * Llama a `callback` una vez, cuando la persona ya se desplazó y `element` está por entrar en
 * pantalla (#448): así las animaciones no compiten con la primera vista. Con "reducir movimiento"
 * no llama nunca. Devuelve la limpieza.
 */
export function onScrollNear(element: Element, callback: () => void): () => void {
  if (
    typeof window.matchMedia !== 'function' ||
    typeof IntersectionObserver === 'undefined' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return () => undefined;
  }

  let disconnect: (() => void) | undefined;
  const observe = () => {
    disconnect = observeNear(element, NEAR_MARGIN, callback);
  };

  if (window.scrollY > 0) observe();
  else window.addEventListener('scroll', observe, { once: true, passive: true });

  return () => {
    window.removeEventListener('scroll', observe);
    disconnect?.();
  };
}
