// Claves de TanStack Query de la ficha del comercio. Sin `'use client'`, para que el Server Component
// que precarga la ficha (#302) y los hooks del navegador compartan las mismas claves.

export const merchantProfileKeys = {
  all: ['merchant-profile'] as const,
  detail: (slug: string) => [...merchantProfileKeys.all, 'detail', slug] as const,
  menu: (slug: string) => [...merchantProfileKeys.all, 'menu', slug] as const,
  reviews: (slug: string) => [...merchantProfileKeys.all, 'reviews', slug] as const,
};
