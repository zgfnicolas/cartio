import { render, screen } from '@testing-library/react';
import Link from 'next/link';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from './card';

function classesOf(element: HTMLElement): string[] {
  return [...element.classList];
}

describe('Card', () => {
  it('es una pieza de cartón: paper, borde de tinta, radio medio, sombra dura y padding de 16 px', () => {
    render(<Card data-testid="card">Contenido</Card>);
    expect(classesOf(screen.getByTestId('card'))).toEqual(
      expect.arrayContaining([
        'bg-paper',
        'border-2',
        'border-ink',
        'rounded-md',
        'shadow-md',
        'p-4',
      ]),
    );
  });

  it('no sube al pasar el mouse si no es interactive', () => {
    render(<Card data-testid="card">Contenido</Card>);
    expect(classesOf(screen.getByTestId('card'))).not.toContain('hover:shadow-lg');
  });

  it('interactive suma el hover que sube y el active que baja', () => {
    render(
      <Card interactive data-testid="card">
        Contenido
      </Card>,
    );
    expect(classesOf(screen.getByTestId('card'))).toEqual(
      expect.arrayContaining([
        'hover:-translate-y-0.5',
        'hover:shadow-lg',
        'active:shadow-sm',
        'motion-reduce:hover:translate-x-0',
      ]),
    );
  });

  it('interactive con asChild renderiza un enlace con las clases de la tarjeta', () => {
    render(
      <Card asChild interactive>
        <Link href="/comercios/el-bodegon">El Bodegón</Link>
      </Card>,
    );
    const link = screen.getByRole('link', { name: 'El Bodegón' });
    expect(link.getAttribute('href')).toBe('/comercios/el-bodegon');
    expect(classesOf(link)).toEqual(expect.arrayContaining(['bg-paper', 'hover:shadow-lg']));
  });

  it('un className externo pisa el ancho sin perder el resto de las clases', () => {
    render(
      <Card className="w-full" data-testid="card">
        Contenido
      </Card>,
    );
    expect(classesOf(screen.getByTestId('card'))).toEqual(
      expect.arrayContaining(['w-full', 'bg-paper']),
    );
  });
});

describe('CardTitle', () => {
  it('es un h3 por defecto', () => {
    render(<CardTitle>El Bodegón</CardTitle>);
    expect(screen.getByRole('heading', { level: 3, name: 'El Bodegón' })).toBeDefined();
  });

  it('respeta el nivel que pide la pantalla', () => {
    render(<CardTitle as="h2">El Bodegón</CardTitle>);
    expect(screen.getByRole('heading', { level: 2, name: 'El Bodegón' })).toBeDefined();
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
  });

  it('conserva el estilo de h3 con cualquier nivel', () => {
    render(<CardTitle as="h2">El Bodegón</CardTitle>);
    expect(classesOf(screen.getByRole('heading'))).toEqual(
      expect.arrayContaining(['font-display', 'text-xl', 'font-bold']),
    );
  });
});

describe('Card completa', () => {
  it('no tiene violaciones de axe', async () => {
    const { container } = render(
      <Card>
        <CardHeader>
          <CardTitle>El Bodegón</CardTitle>
          <CardDescription>Parrilla · 400 m · Abierto</CardDescription>
        </CardHeader>
        <CardContent>Tira de asado para dos.</CardContent>
        <CardFooter>4,6 · 12 reseñas</CardFooter>
      </Card>,
    );
    await expectNoAxeViolations(container);
  });

  it('una tarjeta que es un enlace no tiene violaciones de axe', async () => {
    const { container } = render(
      <Card asChild interactive>
        <Link href="/comercios/el-bodegon">
          <CardTitle as="h2">El Bodegón</CardTitle>
          <CardDescription>Parrilla</CardDescription>
        </Link>
      </Card>,
    );
    await expectNoAxeViolations(container);
  });
});
