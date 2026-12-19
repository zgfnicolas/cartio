'use server';

// Server Action del formulario público de alta de comercio (#302, ADR 0014). Es el único formulario
// sin sesión ni cookies: valida con el esquema de `packages/shared` y llama a la API desde el
// servidor con `X-Proxy-Secret` y la IP del cliente (así el límite por IP de RNF-08 no ve la de
// Vercel). Un archivo `'use server'` solo exporta funciones async: el estado vive en
// `onboarding-state.ts`.

import { merchantOnboardingRequestSchema, merchantOnboardingResponseSchema } from '@cartio/shared';
import { isIP } from 'node:net';

import { headers } from 'next/headers';

import { serverApiPost, SERVER_API_WRITE_TIMEOUT_MS } from '@/lib/api/server-api';
import {
  fieldMessages,
  isOnboardingField,
  type OnboardingField,
} from '@/lib/onboarding/field-messages';

import type { OnboardingState, OnboardingValues } from '@/lib/onboarding/onboarding-state';

const messages = {
  rate_limited: 'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
  onboarding_unavailable: 'El formulario para sumar comercios no está disponible en este momento',
  waking: 'El servidor todavía se está despertando. Probá de nuevo en un momento',
  generic: 'Algo salió mal. Probá de nuevo',
} as const;

function readValues(formData: FormData): OnboardingValues {
  // Lista explícita: `Object.fromEntries` traería las claves `$ACTION_*` y el esquema es estricto.
  const read = (name: OnboardingField) => {
    const value = formData.get(name);
    return typeof value === 'string' ? value : '';
  };
  return {
    merchantName: read('merchantName'),
    typeSlug: read('typeSlug'),
    address: read('address'),
    ownerName: read('ownerName'),
    ownerEmail: read('ownerEmail'),
    phone: read('phone'),
    notes: read('notes'),
  };
}

/**
 * IP del cliente tal como la ve Vercel (primer valor de `x-forwarded-for`, que Vercel pisa en el
 * borde); sin ella la API vería la del servidor. Solo se reenvía si es una IP válida.
 */
async function clientIp(): Promise<string | undefined> {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded && isIP(forwarded) ? forwarded : undefined;
}

export async function submitMerchantOnboarding(
  _previous: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const values = readValues(formData);
  const parsed = merchantOnboardingRequestSchema.safeParse(values);

  if (!parsed.success) {
    const fieldErrors: Partial<Record<OnboardingField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0]);
      if (isOnboardingField(field)) fieldErrors[field] = fieldMessages[field];
    }
    return { status: 'error', message: null, fieldErrors, values };
  }

  const result = await serverApiPost(
    '/merchants/onboarding-requests',
    parsed.data,
    merchantOnboardingResponseSchema,
    { forwardedFor: await clientIp(), timeoutMs: SERVER_API_WRITE_TIMEOUT_MS },
  );

  if (result.status === 'ok') return { status: 'sent', message: result.data.message };

  let message: string;
  if (result.status === 'unavailable') message = messages.waking;
  else if (result.code === 'rate_limited' || result.httpStatus === 429)
    message = messages.rate_limited;
  else if (result.code === 'onboarding_unavailable') message = messages.onboarding_unavailable;
  else message = messages.generic;

  return { status: 'error', message, fieldErrors: {}, values };
}
