// Mensajes por campo del formulario de alta de comercio (#291, #302). Los usa el Server Action para
// validar y la pantalla para mostrarlos. Sin `'use client'` ni `'use server'`: son datos puros.

export const onboardingFields = [
  'merchantName',
  'typeSlug',
  'address',
  'ownerName',
  'ownerEmail',
  'phone',
  'notes',
] as const;

export type OnboardingField = (typeof onboardingFields)[number];

export const fieldMessages: Record<OnboardingField, string> = {
  merchantName: 'Escribí el nombre del comercio (al menos 2 caracteres)',
  typeSlug: 'Elegí un tipo de comercio válido',
  address: 'Escribí la dirección del comercio',
  ownerName: 'Escribí tu nombre',
  ownerEmail: 'Ingresá un email válido, como nombre@ejemplo.com',
  phone: 'Ingresá un teléfono válido (entre 6 y 40 caracteres)',
  notes: 'Escribí hasta 500 caracteres en comentarios',
};

export const isOnboardingField = (name: string): name is OnboardingField =>
  (onboardingFields as readonly string[]).includes(name);
