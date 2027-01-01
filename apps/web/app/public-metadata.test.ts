import type { Metadata } from 'next';
import { describe, expect, it, vi } from 'vitest';

import { indexablePaths } from '@/lib/seo/site';

import { metadata as merchants } from './comercios/page';
import { metadata as login } from './ingresar/page';
import { metadata as home } from './page';
import { metadata as menuItems } from './platos/page';
import { metadata as about } from './quienes-somos/page';
import { metadata as register } from './registrarse/page';
import { metadata as onboarding } from './sumar-comercio/page';
import { metadata as terms } from './terminos-y-privacidad/page';

vi.mock('next/headers', () => ({ cookies: () => Promise.resolve(new Set<string>()) }));

const pages: Record<(typeof indexablePaths)[number], Metadata> = {
  '/': home,
  '/comercios': merchants,
  '/platos': menuItems,
  '/quienes-somos': about,
  '/sumar-comercio': onboarding,
  '/terminos-y-privacidad': terms,
  '/ingresar': login,
  '/registrarse': register,
};

describe('metadatos de las páginas públicas (#449)', () => {
  it.each(indexablePaths)('%s tiene título, descripción, canonical y tarjetas', (path) => {
    const metadata = pages[path];

    expect(metadata.title).toBeTruthy();
    expect(metadata.description).toBeTruthy();
    expect(metadata.alternates?.canonical).toBe(path);
    expect(metadata.openGraph).toMatchObject({ url: path, title: metadata.title });
    expect(metadata.openGraph?.images).toBeTruthy();
    expect(metadata.twitter).toMatchObject({ card: 'summary_large_image' });
    expect(metadata.robots).toBeUndefined();
  });
});
