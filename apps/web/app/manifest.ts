import type { MetadataRoute } from 'next';

// Manifest de la PWA (ADR 0013). Next lo sirve en /manifest.webmanifest y lo enlaza en el <head>.
// Íconos: el definitivo de #186 (docs/design.md › Ícono de la app).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Cartio',
    short_name: 'Cartio',
    description: 'Menús, sellos por visita y reseñas verificadas de comercios gastronómicos.',
    lang: 'es-AR',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#fff6e9',
    theme_color: '#fff6e9',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
