import { BackLink } from '@/components/navigation/screen-header';
import { routes } from '@/lib/routes';

export type RedemptionHeaderProps = {
  /** Etiqueta junto a la flecha ("Canje" en `04d` o "Mis sellos" en `04e`). */
  label: string;
};

/** Encabezado de segundo nivel para `/canjes/[redemptionId]` reutilizando `BackLink` (`docs/screens.md:44`). */
export function RedemptionHeader({ label }: RedemptionHeaderProps) {
  return (
    <header className="flex items-center gap-1">
      <BackLink href={routes.stamps} />
      <span className="font-sans text-sm font-semibold text-ink">{label}</span>
    </header>
  );
}
