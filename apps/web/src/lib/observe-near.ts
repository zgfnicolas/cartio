/**
 * Llama a `callback` una vez, cuando `element` está a `margin` de entrar en pantalla (#448). Sin
 * `IntersectionObserver`, enseguida. Devuelve la limpieza.
 */
export function observeNear(element: Element, margin: string, callback: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    const timer = window.setTimeout(callback, 0);
    return () => window.clearTimeout(timer);
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      callback();
    },
    { rootMargin: `0px 0px ${margin} 0px` },
  );
  observer.observe(element);
  return () => observer.disconnect();
}
