import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { Field, FieldDescription, FieldError, FieldLabel } from './field';
import { Input } from './input';
import { Label } from './label';

function EmailField({ error, withHelp = true }: { error?: string; withHelp?: boolean }) {
  return (
    <Field error={error}>
      <FieldLabel>Email</FieldLabel>
      <Input type="email" />
      {withHelp && <FieldDescription>Te mandamos un mail para confirmarlo.</FieldDescription>}
      <FieldError />
    </Field>
  );
}

describe('Field', () => {
  it('al hacer clic en la etiqueta se enfoca el input', async () => {
    render(<EmailField />);
    await userEvent.click(screen.getByText('Email'));
    expect(document.activeElement).toBe(screen.getByLabelText('Email'));
  });

  it('el input se encuentra por su etiqueta', () => {
    render(<EmailField />);
    expect(screen.getByLabelText('Email').tagName).toBe('INPUT');
  });

  it('cada campo tiene sus propios ids', () => {
    render(
      <>
        <Field>
          <FieldLabel>Nombre</FieldLabel>
          <Input />
        </Field>
        <Field>
          <FieldLabel>Apellido</FieldLabel>
          <Input />
        </Field>
      </>,
    );
    expect(screen.getByLabelText('Nombre').id).not.toBe(screen.getByLabelText('Apellido').id);
  });

  it('aria-describedby apunta a la ayuda', () => {
    render(<EmailField />);
    const help = screen.getByText('Te mandamos un mail para confirmarlo.');
    expect(screen.getByLabelText('Email').getAttribute('aria-describedby')).toBe(help.id);
  });

  it('con error, aria-describedby apunta también al mensaje', () => {
    render(<EmailField error="Ese email no es válido" />);
    const help = screen.getByText('Te mandamos un mail para confirmarlo.');
    const error = screen.getByText('Ese email no es válido');
    expect(screen.getByLabelText('Email').getAttribute('aria-describedby')).toBe(
      `${help.id} ${error.id}`,
    );
  });

  it('sin ayuda, aria-describedby no apunta a nada que no exista', () => {
    render(<EmailField withHelp={false} />);
    expect(screen.getByLabelText('Email').hasAttribute('aria-describedby')).toBe(false);
  });

  it('sin ayuda y con error, aria-describedby apunta solo al mensaje', () => {
    render(<EmailField withHelp={false} error="Ese email no es válido" />);
    const error = screen.getByText('Ese email no es válido');
    expect(screen.getByLabelText('Email').getAttribute('aria-describedby')).toBe(error.id);
  });

  it('con error pero sin FieldError, aria-describedby no apunta a un id que no existe', () => {
    render(
      <Field error="Ese email no es válido">
        <FieldLabel>Email</FieldLabel>
        <Input type="email" />
      </Field>,
    );
    const input = screen.getByLabelText('Email');
    expect(input.hasAttribute('aria-describedby')).toBe(false);
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('la ayuda se saca de aria-describedby cuando desaparece', () => {
    const { rerender } = render(<EmailField />);
    rerender(<EmailField withHelp={false} />);
    expect(screen.getByLabelText('Email').hasAttribute('aria-describedby')).toBe(false);
  });

  it('aria-invalid solo aparece con error', () => {
    const { rerender } = render(<EmailField />);
    expect(screen.getByLabelText('Email').hasAttribute('aria-invalid')).toBe(false);

    rerender(<EmailField error="Ese email no es válido" />);
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
  });

  it('al corregir el error desaparecen aria-invalid y el mensaje de aria-describedby', () => {
    const { rerender } = render(<EmailField error="Ese email no es válido" />);
    const error = screen.getByText('Ese email no es válido');
    expect(screen.getByLabelText('Email').getAttribute('aria-describedby')).toContain(error.id);

    rerender(<EmailField />);
    const input = screen.getByLabelText('Email');
    const help = screen.getByText('Te mandamos un mail para confirmarlo.');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.getAttribute('aria-describedby')).toBe(help.id);
    expect(document.getElementById(error.id)).toBeNull();
  });

  it('sin mensaje no hay nodo de error', () => {
    const { container } = render(<EmailField />);
    expect(container.querySelector('[data-slot="field-error"]')).toBeNull();
  });

  it('un error vacío tampoco renderiza el nodo', () => {
    const { container } = render(<EmailField error="" />);
    expect(container.querySelector('[data-slot="field-error"]')).toBeNull();
    expect(screen.getByLabelText('Email').hasAttribute('aria-invalid')).toBe(false);
  });

  it('el mensaje de error va en el color error', () => {
    render(<EmailField error="Ese email no es válido" />);
    expect([...screen.getByText('Ese email no es válido').classList]).toContain('text-error');
  });

  it('apila etiqueta, input, ayuda y error con space-1 entre sí', () => {
    const { container } = render(<EmailField />);
    const classes = [...container.querySelector('[data-slot="field"]')!.classList];
    expect(classes).toEqual(expect.arrayContaining(['flex', 'flex-col', 'gap-1']));
  });

  it('no tiene violaciones de axe sin error', async () => {
    const { container } = render(<EmailField />);
    await expectNoAxeViolations(container);
  });

  it('no tiene violaciones de axe con error', async () => {
    const { container } = render(<EmailField error="Ese email no es válido" />);
    await expectNoAxeViolations(container);
  });
});

describe('Input', () => {
  it('reenvía el ref, para que sirva con register de React Hook Form', () => {
    const ref = createRef<HTMLInputElement>();
    render(<Input ref={ref} aria-label="Nombre" />);
    expect(ref.current).toBe(screen.getByLabelText('Nombre'));
  });

  it('tiene texto de 16 px y un alto mínimo de 44 px', () => {
    render(<Input aria-label="Nombre" />);
    const classes = [...screen.getByLabelText('Nombre').classList];
    expect(classes).toEqual(expect.arrayContaining(['text-base', 'min-h-11']));
  });

  it('lleva el borde de tinta y se pone en error con aria-invalid', () => {
    render(<Input aria-label="Nombre" />);
    const classes = [...screen.getByLabelText('Nombre').classList];
    expect(classes).toEqual(
      expect.arrayContaining(['border-2', 'border-ink', 'aria-invalid:border-error']),
    );
  });

  it('es de texto por defecto y respeta otro type', () => {
    render(
      <>
        <Input aria-label="Nombre" />
        <Input aria-label="Clave" type="password" />
      </>,
    );
    expect(screen.getByLabelText('Nombre').getAttribute('type')).toBe('text');
    expect(screen.getByLabelText('Clave').getAttribute('type')).toBe('password');
  });

  it('fuera de un Field conserva el id y los aria-* que se le pasan', () => {
    render(<Input id="mio" aria-label="Nombre" aria-describedby="ayuda" aria-invalid />);
    const input = screen.getByLabelText('Nombre');
    expect(input.id).toBe('mio');
    expect(input.getAttribute('aria-describedby')).toBe('ayuda');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('dentro de un Field el id del contexto manda sobre el que se le pasa, para que la etiqueta lo enfoque', async () => {
    render(
      <Field>
        <FieldLabel>Nombre</FieldLabel>
        <Input id="otro" />
      </Field>,
    );
    const input = screen.getByLabelText('Nombre');
    expect(input.id).not.toBe('otro');
    await userEvent.click(screen.getByText('Nombre'));
    expect(document.activeElement).toBe(input);
  });

  it('dentro de un Field suma su aria-describedby propio al de la ayuda', () => {
    render(
      <>
        <p id="extra">Solo letras</p>
        <Field>
          <FieldLabel>Nombre</FieldLabel>
          <Input aria-describedby="extra" />
          <FieldDescription>Como figura en tu DNI.</FieldDescription>
        </Field>
      </>,
    );
    const help = screen.getByText('Como figura en tu DNI.');
    expect(screen.getByLabelText('Nombre').getAttribute('aria-describedby')).toBe(
      `extra ${help.id}`,
    );
  });
});

describe('Label', () => {
  it('es un label nativo con el estilo label', () => {
    render(<Label htmlFor="x">Nombre</Label>);
    const label = screen.getByText('Nombre');
    expect(label.tagName).toBe('LABEL');
    expect([...label.classList]).toEqual(expect.arrayContaining(['text-sm', 'font-semibold']));
  });
});
