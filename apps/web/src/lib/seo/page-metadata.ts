import type { Metadata } from 'next';

import { SITE_NAME } from './site';

const defaultImage = {
  url: '/og.jpg',
  width: 1200,
  height: 630,
  alt: 'Cartio: menús, sellos y reseñas verificadas',
};

/**
 * Metadatos de una página pública (#449): título, descripción, canonical, Open Graph y tarjeta de
 * Twitter. Las rutas son relativas: `metadataBase` (layout raíz) las completa.
 */
export function pageMetadata({
  title,
  description,
  path,
  image = defaultImage,
}: {
  title: string;
  description: string;
  path: string;
  image?: { url: string; alt: string; width?: number; height?: number };
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: 'es_AR',
      type: 'website',
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  };
}
