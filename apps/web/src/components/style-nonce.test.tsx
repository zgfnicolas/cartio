import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getNonce, setNonce } from 'get-nonce';
import { afterEach, describe, expect, it } from 'vitest';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

import { StyleNonce } from './style-nonce';

afterEach(() => {
  setNonce('');
  document.head.querySelectorAll('style').forEach((style) => style.remove());
});

describe('StyleNonce', () => {
  it('le pasa a get-nonce el valor que recibe', () => {
    render(<StyleNonce nonce="abc123" />);
    expect(getNonce()).toBe('abc123');
  });

  it('sin nonce no toca el que había', () => {
    setNonce('anterior');
    render(<StyleNonce nonce={null} />);
    expect(getNonce()).toBe('anterior');
  });

  it('no pisa el nonce del documento si el layout se renderiza de nuevo con otro', () => {
    const { rerender } = render(<StyleNonce nonce="abc123" />);
    rerender(<StyleNonce nonce="de-otro-pedido" />);
    expect(getNonce()).toBe('abc123');
  });

  it('no renderiza nada', () => {
    const { container } = render(<StyleNonce nonce="abc123" />);
    expect(container.firstChild).toBeNull();
  });

  it('el <style> que inserta el diálogo al trabar el scroll lleva el nonce', async () => {
    const user = userEvent.setup();
    render(
      <>
        <StyleNonce nonce="abc123" />
        <Dialog>
          <DialogTrigger asChild>
            <Button>Abrir</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>Título</DialogTitle>
            <DialogDescription>Descripción</DialogDescription>
          </DialogContent>
        </Dialog>
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await screen.findByRole('dialog');

    const styles = [...document.head.querySelectorAll('style')];
    expect(styles.length).toBeGreaterThan(0);
    expect(styles.every((style) => style.getAttribute('nonce') === 'abc123')).toBe(true);
  });
});
