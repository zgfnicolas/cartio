// Fotos propias de `public/images/editorial` en WebP (#448). No pasan por el optimizador de
// imágenes (ADR 0013): cada una tiene dos tamaños y el navegador elige con `srcSet`.
const EDITORIAL_WIDTHS = {
  'hero-feast': 1152,
  'stamp-craft': 1024,
  'merchant-kitchen': 1344,
} as const;

export type EditorialImageName = keyof typeof EDITORIAL_WIDTHS;

const SMALL_WIDTH = 640;

/** `src` y `srcSet` de una foto editorial; el `sizes` lo pone quien la muestra. */
export function editorialImage(name: EditorialImageName): { src: string; srcSet: string } {
  const src = `/images/editorial/${name}.webp`;
  return {
    src,
    srcSet: `/images/editorial/${name}-${SMALL_WIDTH}.webp ${SMALL_WIDTH}w, ${src} ${EDITORIAL_WIDTHS[name]}w`,
  };
}
