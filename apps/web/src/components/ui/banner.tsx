// Banners de estado de docs/screens.md › Banners de estado: borde de 2 px, radio `radius-md`,
// padding `space-3`, ícono de 20 px a la izquierda, la primera frase en negrita y el resto en
// regular. Nunca dependen solo del color: siempre llevan ícono y texto. HTML propio.
import { cva } from 'class-variance-authority';
import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

import { cn } from '@/lib/utils';

export type BannerTone = 'info' | 'neutral' | 'plain' | 'success' | 'warning' | 'error';

const bannerVariants = cva(
  'flex items-start gap-3 rounded-md border-2 p-3 text-left font-sans text-sm text-ink',
  {
    variants: {
      tone: {
        // Info de la marca ("Es de un solo uso…").
        info: 'border-ink bg-orange-soft',
        // Info neutra ("No tenemos tu ubicación…").
        neutral: 'border-ink bg-sunken',
        // Aviso sobre la pantalla, sin énfasis ("Ubicación activada…" en `05-sello-mobile`).
        plain: 'border-ink bg-paper',
        success: 'border-success bg-paper shadow-md shadow-success',
        // Aviso: falta un paso ("Verificá tu email para sumar sellos.").
        warning: 'border-ink bg-blue-soft',
        error: 'border-error bg-paper shadow-md shadow-error',
      } satisfies Record<BannerTone, string>,
    },
  },
);

const ICONS = {
  info: Info,
  neutral: Info,
  plain: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleAlert,
} as const satisfies Record<BannerTone, LucideIcon>;

const ICON_COLORS = {
  info: 'text-ink',
  neutral: 'text-ink',
  plain: 'text-ink',
  success: 'text-success',
  warning: 'text-ink',
  error: 'text-error',
} as const satisfies Record<BannerTone, string>;

export type BannerProps = Omit<ComponentProps<'div'>, 'title'> & {
  tone: BannerTone;
  /** La primera frase, en negrita ("La baja es irreversible."). */
  title?: ReactNode;
  /** Ícono de lucide en lugar del del tono (un sobre para el aviso de verificar el email). */
  icon?: LucideIcon;
  /** Color del ícono en lugar del del tono (el pin `text-success` de "Ubicación activada"). */
  iconClassName?: string;
  /**
   * Si es un mensaje que aparece después de una acción (un error al enviar), se anuncia:
   * `alert` para el error y `status` para el resto. Un banner que ya está al cargar la página
   * no necesita anunciarse: pasá `announce={false}`.
   */
  announce?: boolean;
};

export function Banner({
  tone,
  title,
  icon,
  iconClassName,
  announce = true,
  className,
  children,
  ...props
}: BannerProps) {
  const Icon = icon ?? ICONS[tone];
  const role = announce ? (tone === 'error' ? 'alert' : 'status') : undefined;

  return (
    <div
      data-slot="banner"
      data-tone={tone}
      role={role}
      className={cn(bannerVariants({ tone }), className)}
      {...props}
    >
      <Icon
        aria-hidden="true"
        className={cn('mt-px size-5 shrink-0', iconClassName ?? ICON_COLORS[tone])}
      />
      <div className="min-w-0 flex-1 text-pretty">
        {title !== undefined && <strong className="font-semibold">{title}</strong>}
        {title !== undefined && children != null && children !== false && ' '}
        {children}
      </div>
    </div>
  );
}
