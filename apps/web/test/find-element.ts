import { isValidElement, type ComponentType, type ReactElement, type ReactNode } from 'react';

/**
 * Busca en un árbol de elementos de React (sin renderizarlo) el primero de un tipo. Sirve para
 * comprobar el cableado de una página que arma Server Components async, que jsdom no renderiza.
 */
export function findElement<P>(
  node: ReactNode,
  type: ComponentType<P>,
): ReactElement<P> | undefined {
  if (!isValidElement(node)) {
    if (Array.isArray(node)) {
      for (const child of node as ReactNode[]) {
        const found = findElement(child, type);
        if (found) return found;
      }
    }
    return undefined;
  }
  if (node.type === type) return node as ReactElement<P>;
  const children = (node.props as { children?: ReactNode }).children;
  const fallback = (node.props as { fallback?: ReactNode }).fallback;
  return findElement(children, type) ?? findElement(fallback, type);
}
