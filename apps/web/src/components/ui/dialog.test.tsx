import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { Button } from './button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './dialog';

function Example({ onConfirm = vi.fn() }: { onConfirm?: () => void }) {
  return (
    <>
      <button type="button">Fuera del diálogo</button>
      <Dialog>
        <DialogTrigger asChild>
          <Button>Cancelar canje</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Cancelar el canje?</DialogTitle>
            <DialogDescription>El cliente va a conservar sus sellos.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Volver</Button>
            </DialogClose>
            <Button variant="destructive" onClick={onConfirm}>
              Cancelar canje
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

async function openDialog() {
  const user = userEvent.setup();
  render(<Example />);
  const trigger = screen.getByRole('button', { name: 'Cancelar canje' });
  await user.click(trigger);
  return { user, trigger, dialog: await screen.findByRole('dialog') };
}

describe('Dialog', () => {
  it('está cerrado hasta que se toca el disparador', () => {
    render(<Example />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('abre desde el disparador', async () => {
    const { dialog } = await openDialog();
    expect(dialog).toBeDefined();
  });

  it('es un diálogo modal con el título y la descripción conectados', async () => {
    const { dialog } = await openDialog();
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(
      screen.getByRole('dialog', {
        name: '¿Cancelar el canje?',
        description: 'El cliente va a conservar sus sellos.',
      }),
    ).toBe(dialog);
  });

  it('el foco entra al diálogo', async () => {
    const { dialog } = await openDialog();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  });

  it('Tab no saca el foco del diálogo', async () => {
    const { user, dialog } = await openDialog();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    for (let i = 0; i < 8; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('Escape lo cierra y el foco vuelve al disparador', async () => {
    const { user, trigger } = await openDialog();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('el botón Cerrar lo cierra y el foco vuelve al disparador', async () => {
    const { user, trigger } = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('un DialogClose del contenido también lo cierra', async () => {
    const { user } = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('el botón Cerrar tiene un área de 44 px y el ícono es decorativo', async () => {
    const { dialog } = await openDialog();
    const close = screen.getByRole('button', { name: 'Cerrar' });
    expect([...close.classList]).toEqual(expect.arrayContaining(['size-11']));
    expect(close.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(dialog.contains(close)).toBe(true);
  });

  it('las acciones del diálogo funcionan', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(<Example onConfirm={onConfirm} />);
    await user.click(screen.getAllByRole('button', { name: 'Cancelar canje' })[0]!);
    const dialog = await screen.findByRole('dialog');
    await user.click(
      Array.from(dialog.querySelectorAll('button')).find(
        (button) => button.textContent === 'Cancelar canje',
      )!,
    );
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('es una pieza de cartón: paper, borde de tinta, radio grande, sombra grande y 480 px de ancho máximo', async () => {
    const { dialog } = await openDialog();
    expect([...dialog.classList]).toEqual(
      expect.arrayContaining([
        'bg-paper',
        'border-2',
        'border-ink',
        'rounded-lg',
        'shadow-lg',
        'max-w-120',
      ]),
    );
  });

  it('el fondo tapa la página con ink al 50 %', async () => {
    await openDialog();
    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    expect(overlay?.classList.contains('bg-ink/50')).toBe(true);
  });

  it('anima la apertura solo con motion-safe', async () => {
    const { dialog } = await openDialog();
    const animated = [
      ...dialog.classList,
      ...(document.querySelector('[data-slot="dialog-overlay"]')?.classList ?? []),
    ].filter((name) => name.includes('starting:') || name.includes('transition'));
    expect(animated.length).toBeGreaterThan(0);
    expect(animated.every((name) => name.startsWith('motion-safe:'))).toBe(true);
  });

  it('no tiene violaciones de axe con el diálogo abierto', async () => {
    await openDialog();
    await expectNoAxeViolations(document.body);
  });
});
