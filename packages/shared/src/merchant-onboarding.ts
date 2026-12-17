import { z } from 'zod';
import { emailSchema } from './auth.ts';
import { merchantTypeSchema } from './merchants.ts';
import { userNameSchema } from './profile.ts';

function optionalTrimmedTextSchema(minLength: number, maxLength: number) {
  return z
    .string()
    .trim()
    .refine((value) => !value.includes('\0'), 'Revisá el texto ingresado')
    .refine(
      (value) => value === '' || ([...value].length >= minLength && [...value].length <= maxLength),
      `Ingresá entre ${minLength} y ${maxLength} caracteres`,
    )
    .transform((value) => (value === '' ? undefined : value))
    .optional();
}

export const merchantOnboardingRequestSchema = z.strictObject({
  merchantName: z
    .string()
    .trim()
    .refine((value) => [...value].length >= 2)
    .refine((value) => [...value].length <= 80, 'Usá 80 caracteres como máximo')
    .refine((value) => !value.includes('\0')),
  typeSlug: merchantTypeSchema,
  address: z
    .string()
    .trim()
    .min(3)
    .refine((value) => [...value].length <= 200 && !value.includes('\0'), 'Revisá la dirección'),
  ownerName: userNameSchema,
  ownerEmail: emailSchema,
  phone: optionalTrimmedTextSchema(6, 40),
  notes: optionalTrimmedTextSchema(1, 500),
});

export const ONBOARDING_REQUEST_ACCEPTED_MESSAGE =
  'Recibimos tu solicitud. Te vamos a escribir por email para coordinar el alta';

export const merchantOnboardingResponseSchema = z.strictObject({
  message: z.literal(ONBOARDING_REQUEST_ACCEPTED_MESSAGE),
});

export type MerchantOnboardingRequest = z.infer<typeof merchantOnboardingRequestSchema>;
export type MerchantOnboardingResponse = z.infer<typeof merchantOnboardingResponseSchema>;
