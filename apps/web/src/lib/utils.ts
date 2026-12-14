import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Los tamaños propios de los tokens (globals.css). Sin esto, tailwind-merge toma `text-display` y
// `text-h1` por colores y descarta uno de los dos al combinarlos con `text-ink`.
const twMerge = extendTailwindMerge({ extend: { theme: { text: ['display', 'h1'] } } });

/** Une clases condicionales y resuelve los choques de Tailwind: la última gana (shadcn/ui). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
