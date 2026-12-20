// Estado del formulario de alta de comercio (#302). Vive aparte de `app/sumar-comercio/actions.ts` porque un archivo
// `'use server'` solo puede exportar funciones async.

import type { OnboardingField } from '@/lib/onboarding/field-messages';

export type OnboardingValues = Record<OnboardingField, string>;

export type OnboardingState =
  | { status: 'idle' }
  | {
      status: 'error';
      /** Error de todo el formulario (API caída, límite de intentos); `null` si solo hay errores de campo. */
      message: string | null;
      fieldErrors: Partial<Record<OnboardingField, string>>;
      /** Lo que escribió la persona, para repoblar el formulario. */
      values: OnboardingValues;
    }
  | { status: 'sent'; message: string };

export type OnboardingAction = (
  previous: OnboardingState,
  formData: FormData,
) => Promise<OnboardingState>;

export const initialOnboardingState: OnboardingState = { status: 'idle' };

export const emptyOnboardingValues: OnboardingValues = {
  merchantName: '',
  typeSlug: 'restaurant',
  address: '',
  ownerName: '',
  ownerEmail: '',
  phone: '',
  notes: '',
};
