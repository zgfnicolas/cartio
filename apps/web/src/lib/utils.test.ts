import { describe, expect, it } from 'vitest';

import { cn } from './utils';

describe('cn', () => {
  it('descarta las clases condicionales falsas', () => {
    const raised = false;
    expect(cn('border-2', raised && 'shadow-md', undefined, 'bg-paper')).toBe('border-2 bg-paper');
  });

  it('deja la última clase cuando dos de Tailwind chocan', () => {
    expect(cn('shadow-md bg-paper', 'shadow-sm')).toBe('bg-paper shadow-sm');
  });

  it('reconoce los colores propios de los tokens como del mismo grupo', () => {
    expect(cn('bg-cream', 'bg-orange')).toBe('bg-orange');
  });

  it('conserva el tamaño propio de los tokens al sumar un color de texto', () => {
    expect(cn('text-h1', 'text-ink')).toBe('text-h1 text-ink');
    expect(cn('text-ink-muted', 'text-display')).toBe('text-ink-muted text-display');
  });

  it('deja el último tamaño de texto cuando uno es propio de los tokens', () => {
    expect(cn('text-base', 'text-h1')).toBe('text-h1');
    expect(cn('text-h1', 'text-display')).toBe('text-display');
  });
});
