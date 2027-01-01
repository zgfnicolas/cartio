'use client';

import { MessageCircle, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { Dialog as DialogPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { Button } from '@/components/ui/button';
import { DialogOverlay } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/auth/session-provider';
import { loginPath, routes } from '@/lib/routes';
import { useLazyComponent } from '@/lib/use-lazy-component';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';

import type { AssistantConversation } from './assistant-conversation';
import { useAssistant } from './assistant-provider';

// La conversación es lo pesado del panel: se baja al abrirlo (#448). El estado vive en
// `AssistantProvider`, así que no se pierde.
const loadConversation = () =>
  import('./assistant-conversation').then((module) => module.AssistantConversation);

function LazyConversation(props: ComponentProps<typeof AssistantConversation>) {
  const { Component, failed, retry } = useLazyComponent(loadConversation);
  if (Component) return <Component {...props} />;
  if (failed) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 p-4">
        <p className="text-sm">No pudimos cargar el asistente. Revisá tu conexión.</p>
        <Button type="button" onClick={retry}>
          Reintentar
        </Button>
      </div>
    );
  }
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-3 p-4">
      <span className="sr-only">Cargando el asistente…</span>
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

/**
 * Desde `md` el panel flota y deja usar la página; antes es una hoja inferior modal. Es el mismo
 * corte (48rem) de los `md:` de abajo y de la regla de `.assistant-launcher` en `globals.css`: si
 * cambia uno, cambian los tres.
 */
const DESKTOP_QUERY = '(min-width: 48rem)';

function VisitorInvite({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="flex flex-col gap-4 overflow-y-auto px-4 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <h3 className="font-display text-xl font-bold">Preguntale a Cartio dónde comer</h3>
      <p className="text-sm text-ink-muted">
        Contale qué tenés ganas de comer y te sugiere comercios y platos de Cartio, con reseñas de
        visitas verificadas. Para usarlo, ingresá con tu cuenta.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href={loginPath(routes.assistant)} onClick={onNavigate}>
            Ingresar
          </Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href={routes.register} onClick={onNavigate}>
            Crear cuenta
          </Link>
        </Button>
      </div>
    </div>
  );
}

/**
 * El asistente como panel (#269): un botón flotante abajo a la derecha y, al tocarlo, en el celular
 * una hoja inferior alta y modal; desde `md`, un panel flotante que no bloquea la página. Radix
 * pone el foco en el panel, lo devuelve al botón al cerrar y cierra con Escape. La conversación
 * vive en `AssistantProvider`, así cerrar el panel no la borra ni corta una consulta en curso.
 */
export function AssistantPanel() {
  const { open, setOpen, openAreaSelector } = useAssistant();
  const { status } = useSession();
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const visitor = status === 'visitor';
  // En el celular, ir a otra pantalla desde el panel lo cierra; en escritorio queda abierto.
  const closeOnMobile = () => {
    if (!desktop) setOpen(false);
  };
  // En móvil `AssistantPanel` es modal (`z-50`): cerramos temporalmente la hoja para no apilar dos
  // modales ni doble overlay y la reabrimos al cerrar `AreaSelectorDialog` (#423).
  const handleOpenAreaSelector = () => {
    if (desktop) {
      openAreaSelector();
      return;
    }
    setOpen(false);
    openAreaSelector({ onClosed: () => setOpen(true) });
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen} modal={!desktop}>
      <DialogPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label="Preguntar al asistente"
          className={cn(
            'assistant-launcher fixed right-4 z-40 inline-flex size-14 items-center justify-center gap-2 rounded-full border-2 border-ink bg-orange text-ink shadow-md',
            'bottom-[calc(var(--bottom-nav-offset)+1rem)] md:right-6 md:bottom-6 md:size-auto md:min-h-12 md:px-5',
            'motion-safe:transition-[transform,box-shadow] motion-safe:duration-120',
            'hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-lg active:translate-x-0.5 active:translate-y-0.5 active:shadow-sm',
            'motion-reduce:hover:translate-x-0 motion-reduce:hover:translate-y-0 motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue',
            'data-[state=open]:hidden',
          )}
        >
          <MessageCircle aria-hidden="true" className="size-6" />
          <span className="hidden font-sans text-base font-semibold md:inline">Preguntar</span>
        </button>
      </DialogPrimitive.Trigger>

      <DialogPrimitive.Portal>
        {!desktop && <DialogOverlay />}
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // En escritorio el panel convive con la página: tocar afuera no lo cierra.
          onInteractOutside={(event) => {
            if (desktop) event.preventDefault();
          }}
          className={cn(
            // `overflow-clip` y no `hidden`: `scrollIntoView` de la conversación también desplaza a los
            // contenedores `hidden`, y el encabezado se iba hacia arriba dejando el compositor a mitad.
            'fixed z-50 flex flex-col overflow-clip border-2 border-ink bg-cream text-ink shadow-lg',
            // Celular: hoja alta, pegada abajo, sin borde inferior.
            'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-lg border-b-0',
            // La conversación ocupa el alto entero; la invitación al visitante, solo lo que necesita.
            !visitor && 'h-[85dvh] md:h-[min(38.75rem,calc(100dvh-6rem))]',
            'max-md:motion-safe:transition-transform max-md:motion-safe:duration-200 max-md:motion-safe:starting:translate-y-full',
            // Escritorio: panel flotante abajo a la derecha.
            'md:inset-x-auto md:right-6 md:bottom-6 md:max-h-[min(38.75rem,calc(100dvh-6rem))] md:w-100 md:rounded-lg md:border-b-2',
            'md:motion-safe:transition-[opacity,translate] md:motion-safe:duration-150 md:motion-safe:starting:translate-y-2 md:motion-safe:starting:opacity-0',
          )}
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-2 h-1 w-8 shrink-0 rounded-full bg-cream/60 md:hidden"
          />
          {/* `div` y no `header`: dentro del diálogo contaría como un segundo encabezado de página. */}
          <div className="flex shrink-0 items-start gap-3 border-b-2 border-ink bg-ink px-4 pt-2 pb-3 text-cream md:pt-3">
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="flex items-center gap-2 font-display text-2xl font-bold text-cream">
                <Sparkles aria-hidden="true" className="size-6 shrink-0 text-lime" />
                <span>Asistente de IA</span>
              </DialogPrimitive.Title>
              <p className="text-xs text-cream/80">
                Responde solo con comercios, platos y reseñas de Cartio.
              </p>
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Cerrar el asistente"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-md border-2 border-cream/60 bg-ink text-cream transition-colors hover:border-lime hover:bg-lime hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </DialogPrimitive.Close>
          </div>

          {visitor ? (
            <VisitorInvite onNavigate={() => setOpen(false)} />
          ) : (
            <LazyConversation
              onNavigate={closeOnMobile}
              onOpenAreaSelector={handleOpenAreaSelector}
            />
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
