import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import {
  BottomSheet,
  BottomSheetBody,
  BottomSheetClose,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetFooter,
  BottomSheetHeader,
  BottomSheetTitle,
  BottomSheetTrigger,
} from './bottom-sheet';
import { Button } from './button';

function Example({ onClear = vi.fn(), onApply = vi.fn() }) {
  return (
    <BottomSheet>
      <BottomSheetTrigger asChild>
        <Button variant="secondary">Filtros</Button>
      </BottomSheetTrigger>
      <BottomSheetContent>
        <BottomSheetHeader>
          <BottomSheetTitle>Filtros</BottomSheetTitle>
          <button type="button" onClick={onClear}>
            Limpiar
          </button>
        </BottomSheetHeader>
        <BottomSheetDescription>Elegí qué comercios ver.</BottomSheetDescription>
        <BottomSheetBody>
          <fieldset>
            <legend>Tipo</legend>
            <label>
              <input type="checkbox" /> Cafetería
            </label>
          </fieldset>
        </BottomSheetBody>
        <BottomSheetFooter>
          <BottomSheetClose asChild>
            <Button variant="secondary">Cancelar</Button>
          </BottomSheetClose>
          <Button onClick={onApply}>Ver comercios</Button>
        </BottomSheetFooter>
      </BottomSheetContent>
    </BottomSheet>
  );
}

async function openSheet(props: Parameters<typeof Example>[0] = {}) {
  const user = userEvent.setup();
  render(<Example {...props} />);
  const trigger = screen.getByRole('button', { name: 'Filtros' });
  await user.click(trigger);
  return { user, trigger, sheet: await screen.findByRole('dialog') };
}

describe('BottomSheet', () => {
  it('está cerrada hasta que se toca el disparador', () => {
    render(<Example />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('es un diálogo modal con título y descripción', async () => {
    const { sheet } = await openSheet();
    expect(sheet.getAttribute('aria-modal')).toBe('true');
    expect(
      screen.getByRole('dialog', { name: 'Filtros', description: 'Elegí qué comercios ver.' }),
    ).toBe(sheet);
  });

  it('el título es un h2', async () => {
    await openSheet();
    expect(screen.getByRole('heading', { level: 2, name: 'Filtros' })).toBeTruthy();
  });

  it('en el celular sale de abajo con radio arriba y en sm es un diálogo centrado', async () => {
    const { sheet } = await openSheet();
    expect([...sheet.classList]).toEqual(
      expect.arrayContaining([
        'bottom-0',
        'inset-x-0',
        'rounded-t-lg',
        'sm:top-1/2',
        'sm:rounded-lg',
      ]),
    );
  });

  it('la manija es decorativa', async () => {
    const { sheet } = await openSheet();
    const handle = sheet.firstElementChild;
    expect(handle?.getAttribute('aria-hidden')).toBe('true');
  });

  it('el foco entra y vuelve al disparador al cancelar', async () => {
    const { user, sheet, trigger } = await openSheet();
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('cierra con Escape', async () => {
    const { user } = await openSheet();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('la acción del título y la del pie funcionan', async () => {
    const onClear = vi.fn();
    const onApply = vi.fn();
    const { user } = await openSheet({ onClear, onApply });
    await user.click(screen.getByRole('button', { name: 'Limpiar' }));
    await user.click(screen.getByRole('button', { name: 'Ver comercios' }));
    expect(onClear).toHaveBeenCalledOnce();
    expect(onApply).toHaveBeenCalledOnce();
  });

  it('no tiene violaciones de accesibilidad', async () => {
    const { sheet } = await openSheet();
    await expectNoAxeViolations(sheet);
  });
});
