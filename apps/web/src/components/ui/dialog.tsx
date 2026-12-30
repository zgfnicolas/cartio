'use client';

// Basado en el Dialog `new-york` de shadcn/ui, adaptado a docs/design.md › Diálogo.
// Cambios: sin `tw-animate-css` (la apertura usa `starting:` y solo con `motion-safe`), fondo
// `bg-ink/50` (la única transparencia del sistema: tapa la página sin esconderla), botón de cierre
// de 44 px y `aria-modal`.
// El foco inicial, la trampa de foco, Escape y la vuelta del foco al disparador son de Radix: no
// los envuelvas. El título es obligatorio: si la pantalla no lo quiere a la vista, `className="sr-only"`.
// Al trabar el scroll, Radix inserta un `<style>` que la CSP solo deja pasar con nonce:
// `StyleNonce` (src/components/style-nonce.tsx) se monta en el layout.
import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

/** Fondo de tinta al 50 % que tapa la página. Lo comparten el diálogo y la hoja inferior. */
export function DialogOverlay({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        'fixed inset-0 z-50 bg-ink/50 motion-safe:transition-opacity motion-safe:duration-150 motion-safe:starting:opacity-0',
        className,
      )}
      {...props}
    />
  );
}

export type DialogContentProps = ComponentProps<typeof DialogPrimitive.Content> & {
  /** Clases opcionales para el overlay (por ejemplo elevar el `z-index` sobre otro panel `z-50`). */
  overlayClassName?: string | undefined;
};

export function DialogContent({
  className,
  overlayClassName,
  children,
  ...props
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay className={overlayClassName} />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        aria-modal="true"
        className={cn(
          'fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-120 -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto',
          'rounded-lg border-2 border-ink bg-paper p-4 text-ink shadow-lg',
          'motion-safe:transition-[opacity,scale] motion-safe:duration-150 motion-safe:starting:scale-95 motion-safe:starting:opacity-0',
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          aria-label="Cerrar"
          className="absolute top-2 right-2 inline-flex size-11 items-center justify-center rounded-sm border-2 border-ink bg-paper shadow-sm motion-safe:transition-[transform,box-shadow] motion-safe:duration-120 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0 [&_svg]:size-5 [&_svg]:shrink-0"
        >
          <X aria-hidden="true" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<'div'>) {
  // `pr-9`: deja lugar al botón de cierre, que va en la esquina.
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex flex-col gap-1 pr-9', className)}
      {...props}
    />
  );
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('font-display text-xl font-bold', className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('font-sans text-sm text-ink-muted', className)}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn('flex flex-col-reverse gap-3 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  );
}
