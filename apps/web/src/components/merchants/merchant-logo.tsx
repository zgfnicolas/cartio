import { cn } from '@/lib/utils';

// Tintes del logo sin foto (docs/design.md › Tarjeta de comercio). `lime` no va: es de la recompensa.
const LOGO_TINTS = ['bg-orange-soft', 'bg-blue-soft'] as const;

/** Iniciales del comercio: la primera letra de las dos primeras palabras ("Café Martínez" → "CM"). */
export function merchantInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase('es-AR'))
    .join('');
}

/** Tinte elegido por el id, para que el mismo comercio tenga siempre el mismo color. */
export function merchantLogoTint(id: string): (typeof LOGO_TINTS)[number] {
  let sum = 0;
  for (const char of id) sum += char.charCodeAt(0);
  return LOGO_TINTS[sum % LOGO_TINTS.length] ?? LOGO_TINTS[0];
}

export type MerchantLogoProps = {
  merchant: { id: string; name: string; logoUrl: string | null };
  /** Las primeras tarjetas cargan el logo de inmediato; el resto de forma diferida. */
  priority?: boolean;
  className?: string;
};

/** Círculo de 48 px con el logo o, si no hay, las iniciales sobre un tinte. Es decorativo. */
export function MerchantLogo({ merchant, priority = false, className }: MerchantLogoProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-ink',
        merchant.logoUrl ? 'bg-paper' : merchantLogoTint(merchant.id),
        className,
      )}
    >
      {merchant.logoUrl ? (
        <img
          src={merchant.logoUrl}
          alt=""
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className="size-full object-cover"
        />
      ) : (
        <span className="font-display text-base font-extrabold text-ink">
          {merchantInitials(merchant.name)}
        </span>
      )}
    </div>
  );
}
