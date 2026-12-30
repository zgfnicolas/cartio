'use client';

import { useState } from 'react';

import { cn } from '@/lib/utils';

const sizeClasses = {
  sm: 'size-8 text-sm',
  lg: 'size-24 text-h1',
} as const;

const sizePixels = { sm: 32, lg: 96 } as const;

export type UserAvatarProps = {
  name: string;
  photoUrl: string | null;
  /** Texto alternativo de la foto; `""` si el nombre ya se lee al lado. */
  alt: string;
  size?: keyof typeof sizeClasses;
  className?: string;
};

/** Primera letra del nombre, también si empieza con una letra acentuada o un emoji. */
export function initialOf(name: string): string {
  return ([...name.trim()][0] ?? '').toLocaleUpperCase('es-AR');
}

/**
 * Foto de perfil o, sin foto, la inicial del nombre (plan #74, decisión 3). La foto va con `<img>` y
 * no con `next/image`: ya llega reducida del celular y así no gasta la optimización de Vercel. Si
 * la URL no carga, vuelve a la inicial. La inicial es decorativa: el nombre ya se lee al lado.
 */
export function UserAvatar({ name, photoUrl, alt, size = 'lg', className }: UserAvatarProps) {
  // La URL que falló: si cambia la foto, se vuelve a intentar.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const base = cn('shrink-0 rounded-full border-2 border-ink', sizeClasses[size], className);

  if (photoUrl && photoUrl !== failedUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- decisión 3 del plan #74: sin next/image.
      <img
        src={photoUrl}
        alt={alt}
        width={sizePixels[size]}
        height={sizePixels[size]}
        decoding="async"
        // La dirección de la página no le sirve a Storage.
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(photoUrl)}
        className={cn(base, 'object-cover')}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      data-slot="avatar-initial"
      // Inicial sobre `blue-soft`, como el avatar de docs/screens.md › Encabezados de celular.
      className={cn(
        base,
        'inline-flex items-center justify-center bg-blue-soft font-display font-extrabold text-ink',
      )}
    >
      {initialOf(name)}
    </span>
  );
}
