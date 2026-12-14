'use client';

// Barra segmentada de docs/screens.md › Barra de pestañas segmentada: una caja con borde de tinta
// y radio `radius-md`; la opción activa en `ink` con texto `paper`, la otra en `paper`.
// Tiene dos formas, según lo que hace:
// - Pestañas (`SegmentedTabs`): cambian lo que se ve en la misma pantalla ("Menú | Reseñas").
//   Son las Tabs de Radix: `tablist`, `tab` y `tabpanel`, con flechas, Inicio y Fin. Para dejar la
//   pestaña en la URL, controlala con `value` y `onValueChange`.
// - Enlaces (`SegmentedNav`): llevan a otra ruta ("Iniciar sesión | Crear cuenta"). Son enlaces
//   comunes dentro de un `nav`, con `aria-current="page"` en el actual: no son pestañas.
import { Slot, Tabs as TabsPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

const listClasses = 'flex w-full rounded-md border-2 border-ink bg-paper';

// El radio interno es el de la caja menos su borde, para que el fondo activo no se salga.
// `relative z-10` al enfocar: el anillo de foco queda por encima de la opción vecina.
const segmentClasses = [
  'inline-flex min-h-11 flex-1 items-center justify-center gap-2 px-3 py-2',
  'font-sans text-sm font-semibold whitespace-nowrap text-ink',
  'focus-visible:relative focus-visible:z-10',
  '[&_svg]:size-5 [&_svg]:shrink-0',
];

export const SegmentedTabs = TabsPrimitive.Root;

export function SegmentedTabsList({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="segmented-tabs-list"
      className={cn(listClasses, className)}
      {...props}
    />
  );
}

export function SegmentedTabsTrigger({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="segmented-tabs-trigger"
      className={cn(
        segmentClasses,
        'first:rounded-l-[10px] last:rounded-r-[10px] not-first:border-l-2 not-first:border-ink',
        'bg-paper data-[state=active]:bg-ink data-[state=active]:text-paper',
        className,
      )}
      {...props}
    />
  );
}

export function SegmentedTabsContent({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="segmented-tabs-content"
      className={cn('flex flex-col gap-4', className)}
      {...props}
    />
  );
}

export type SegmentedNavProps = ComponentProps<'nav'> & {
  /** Nombre del grupo para los lectores de pantalla ("Cuenta"). */
  'aria-label': string;
};

export function SegmentedNav({ className, children, ...props }: SegmentedNavProps) {
  return (
    <nav data-slot="segmented-nav" {...props}>
      <ul className={cn(listClasses, 'list-none p-0', className)}>{children}</ul>
    </nav>
  );
}

export type SegmentedNavLinkProps = ComponentProps<'a'> & {
  /** Si es la ruta actual: queda marcada y lleva `aria-current="page"`. */
  current: boolean;
  /** Usa el hijo como enlace, para pasar el `Link` de Next: `<SegmentedNavLink asChild current><Link …/></SegmentedNavLink>`. */
  asChild?: boolean;
};

export function SegmentedNavLink({
  current,
  asChild = false,
  className,
  ...props
}: SegmentedNavLinkProps) {
  const Comp = asChild ? Slot.Root : 'a';
  return (
    <li className="group/segment flex flex-1">
      <Comp
        data-slot="segmented-nav-link"
        aria-current={current ? 'page' : undefined}
        className={cn(
          segmentClasses,
          // El borde y el radio van por posición del `li`, no del enlace.
          'group-first/segment:rounded-l-[10px] group-last/segment:rounded-r-[10px]',
          'group-not-first/segment:border-l-2 group-not-first/segment:border-ink',
          'no-underline',
          current ? 'bg-ink text-paper' : 'bg-paper',
          className,
        )}
        {...props}
      />
    </li>
  );
}
