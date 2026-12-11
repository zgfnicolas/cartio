'use client';

// Hoja inferior de docs/screens.md › Hoja inferior (`09b`, `13f`), sobre el Dialog de Radix: en el
// celular sale desde abajo, con radio `radius-lg` arriba y una manija; desde `sm` es un diálogo
// centrado, como `DialogContent`. El fondo es el mismo `DialogOverlay`.
// Arriba va el título (`h2`) y, si hace falta, una acción a la derecha ("Limpiar"); en el medio el
// contenido, que se desplaza solo; al pie las acciones, siempre a la vista.
// La manija es solo una señal visual: la hoja se cierra con Escape, tocando el fondo o con
// "Cancelar", no arrastrándola.
// El foco, la trampa de foco, Escape y la vuelta del foco al disparador son de Radix.
import { Dialog as DialogPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

import { DialogOverlay } from './dialog';

export const BottomSheet = DialogPrimitive.Root;
export const BottomSheetTrigger = DialogPrimitive.Trigger;
export const BottomSheetClose = DialogPrimitive.Close;

export function BottomSheetContent({
  className,
  children,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="bottom-sheet-content"
        aria-modal="true"
        className={cn(
          'fixed z-50 flex max-h-[85dvh] flex-col border-2 border-ink bg-paper text-ink shadow-lg',
          // Celular: pegada abajo, a todo el ancho, sin borde inferior.
          'inset-x-0 bottom-0 rounded-t-lg border-b-0',
          'max-sm:motion-safe:transition-transform max-sm:motion-safe:duration-200 max-sm:motion-safe:starting:translate-y-full',
          // Desde `sm`: diálogo centrado de 480 px.
          'sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100%-2rem)] sm:max-w-120 sm:-translate-x-1/2 sm:-translate-y-1/2',
          'sm:max-h-[calc(100dvh-2rem)] sm:rounded-lg sm:border-b-2',
          'sm:motion-safe:transition-[opacity,scale] sm:motion-safe:duration-150 sm:motion-safe:starting:scale-95 sm:motion-safe:starting:opacity-0',
          className,
        )}
        {...props}
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-2 h-1 w-8 shrink-0 rounded-full bg-ink-muted sm:hidden"
        />
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

/** Fila del título: el título a la izquierda y, si hay, una acción a la derecha. */
export function BottomSheetHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="bottom-sheet-header"
      className={cn('flex shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-2', className)}
      {...props}
    />
  );
}

export function BottomSheetTitle({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="bottom-sheet-title"
      className={cn('font-display text-2xl font-bold', className)}
      {...props}
    />
  );
}

export function BottomSheetDescription({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="bottom-sheet-description"
      className={cn('px-4 font-sans text-sm text-ink-muted', className)}
      {...props}
    />
  );
}

/** El contenido que se desplaza entre el título y el pie. */
export function BottomSheetBody({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="bottom-sheet-body"
      className={cn('flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-3', className)}
      {...props}
    />
  );
}

/** Acciones en fila: Secundario a la izquierda ("Cancelar") y Primario a la derecha. */
export function BottomSheetFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="bottom-sheet-footer"
      className={cn(
        'flex shrink-0 gap-3 border-t-2 border-line-muted px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] *:flex-1',
        className,
      )}
      {...props}
    />
  );
}
