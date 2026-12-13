import { X } from 'lucide-react';
import Link from 'next/link';

// Encabezado "✕ título" de los flujos de docs/screens.md › Encabezados de celular ("Sumar sello",
// para Escanear y Mi QR): barra `paper` a todo el ancho con borde inferior, el "✕" en un área de 44 px y el
// nombre del flujo en `label`. Solo se ve en el celular: ahí `AppShell` saca las barras de
// navegación de estas rutas (#208); en escritorio queda la barra superior, que ya ofrece a dónde
// ir. El título no es el `h1`: el `h1` es el de la pantalla.

export type FlowHeaderProps = {
  /** Nombre del flujo ("Sumar sello"). */
  title: string;
  /** A dónde lleva el "✕". */
  closeHref: string;
};

export function FlowHeader({ title, closeHref }: FlowHeaderProps) {
  return (
    <header className="flex items-center gap-1 border-b-2 border-ink bg-paper px-2 md:hidden">
      <Link
        href={closeHref}
        aria-label="Cerrar"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink"
      >
        <X aria-hidden="true" className="size-6" />
      </Link>
      <span className="font-sans text-sm font-semibold text-ink">{title}</span>
    </header>
  );
}
