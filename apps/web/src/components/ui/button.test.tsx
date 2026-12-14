import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { Button } from './button';

function classesOf(element: HTMLElement): string[] {
  return [...element.classList];
}

describe('Button', () => {
  it.each([
    ['default', ['bg-orange', 'text-ink']],
    ['secondary', ['bg-paper', 'text-ink']],
    ['blue', ['bg-blue', 'text-white']],
    ['destructive', ['bg-error', 'text-white']],
  ] as const)('la variante %s pone sus colores', (variant, expected) => {
    render(<Button variant={variant}>Guardar</Button>);
    expect(classesOf(screen.getByRole('button', { name: 'Guardar' }))).toEqual(
      expect.arrayContaining([...expected]),
    );
  });

  it('es la variante primaria y el tamaño de 44 px si no se pide otra cosa', () => {
    render(<Button>Guardar</Button>);
    const classes = classesOf(screen.getByRole('button'));
    expect(classes).toContain('bg-orange');
    expect(classes).toContain('min-h-11');
    expect(classes).not.toContain('min-h-12');
  });

  it('el tamaño cashier sube el alto mínimo a 48 px', () => {
    render(<Button size="cashier">Entregar</Button>);
    const classes = classesOf(screen.getByRole('button'));
    expect(classes).toContain('min-h-12');
    expect(classes).not.toContain('min-h-11');
  });

  it('tiene la mecánica de cartón: borde, sombra dura, hover que sube y active que baja', () => {
    render(<Button>Guardar</Button>);
    expect(classesOf(screen.getByRole('button'))).toEqual(
      expect.arrayContaining([
        'border-2',
        'border-ink',
        'shadow-md',
        'hover:-translate-y-0.5',
        'hover:shadow-lg',
        'active:translate-y-0.5',
        'active:shadow-sm',
        'motion-safe:transition-[transform,box-shadow]',
        'motion-reduce:hover:translate-x-0',
      ]),
    );
  });

  it('es type="button" por defecto, para no enviar formularios sin querer', () => {
    render(<Button>Guardar</Button>);
    expect(screen.getByRole('button').getAttribute('type')).toBe('button');
  });

  it('respeta un type="submit" explícito', () => {
    render(<Button type="submit">Enviar</Button>);
    expect(screen.getByRole('button').getAttribute('type')).toBe('submit');
  });

  it('un className externo pisa el ancho sin perder el resto de las clases', () => {
    render(<Button className="w-full">Guardar</Button>);
    expect(classesOf(screen.getByRole('button'))).toEqual(
      expect.arrayContaining(['w-full', 'bg-orange']),
    );
  });

  it('con asChild renderiza un enlace con las clases del botón', () => {
    render(
      <Button asChild variant="blue">
        <Link href="/comercios/el-bodegon">Cómo llegar</Link>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Cómo llegar' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/comercios/el-bodegon');
    expect(link.hasAttribute('type')).toBe(false);
    expect(classesOf(link)).toEqual(expect.arrayContaining(['bg-blue', 'border-2', 'min-h-11']));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sin onClick ni loading no pone ningún manejador, para poder usarse en un Server Component', () => {
    const element = Button({ children: 'Guardar' });
    expect(Object.values(element.props as Record<string, unknown>)).not.toContainEqual(
      expect.any(Function),
    );
  });

  it('un botón deshabilitado no dispara onClick', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Guardar
      </Button>,
    );
    await userEvent.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('dispara onClick cuando está habilitado', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Guardar</Button>);
    await userEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  describe('loading', () => {
    it('marca aria-busy y aria-disabled', () => {
      render(<Button loading>Guardando</Button>);
      const button = screen.getByRole('button');
      expect(button.getAttribute('aria-busy')).toBe('true');
      expect(button.getAttribute('aria-disabled')).toBe('true');
    });

    it('sin loading no deja ninguno de los dos atributos', () => {
      render(<Button>Guardar</Button>);
      const button = screen.getByRole('button');
      expect(button.hasAttribute('aria-busy')).toBe(false);
      expect(button.hasAttribute('aria-disabled')).toBe(false);
    });

    it('conserva el foco: no usa el atributo disabled', async () => {
      render(<Button loading>Guardando</Button>);
      await userEvent.tab();
      const button = screen.getByRole('button');
      expect(button.hasAttribute('disabled')).toBe(false);
      expect(document.activeElement).toBe(button);
    });

    it('no dispara onClick', async () => {
      const onClick = vi.fn();
      render(
        <Button loading onClick={onClick}>
          Guardando
        </Button>,
      );
      await userEvent.click(screen.getByRole('button'));
      expect(onClick).not.toHaveBeenCalled();
    });

    it('no vuelve a enviar el formulario', async () => {
      const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
      render(
        <form onSubmit={onSubmit}>
          <Button type="submit" loading>
            Guardando
          </Button>
        </form>,
      );
      await userEvent.click(screen.getByRole('button'));
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  describe('accesibilidad', () => {
    it('no tiene violaciones de axe en ninguna variante, tamaño ni estado', async () => {
      const { container } = render(
        <div>
          <Button>Primario</Button>
          <Button variant="secondary">Secundario</Button>
          <Button variant="blue" size="cashier">
            Azul
          </Button>
          <Button variant="destructive">Destructivo</Button>
          <Button disabled>Deshabilitado</Button>
          <Button loading>Cargando</Button>
          <Button aria-label="Buscar">
            <Search aria-hidden="true" />
          </Button>
          <Button asChild>
            <a href="/menu">Ver menú</a>
          </Button>
        </div>,
      );
      await expectNoAxeViolations(container);
    });

    it('un botón solo con ícono y sin aria-label falla axe', async () => {
      const { container } = render(
        <Button>
          <Search aria-hidden="true" />
        </Button>,
      );
      await expect(expectNoAxeViolations(container)).rejects.toThrow(/button-name/);
    });
  });
});
