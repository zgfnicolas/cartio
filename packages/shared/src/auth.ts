import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(10, 'Usá al menos 10 caracteres')
  .refine((password) => [...password].length >= 10, 'Usá al menos 10 caracteres');

export const registerRequestSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .refine((name) => !name.includes('\0') && [...name].length <= 80, 'Revisá el nombre')
    .meta({ maxLength: 80 }),
  email: z.string().trim().toLowerCase().pipe(z.email()).meta({ format: 'email' }),
  password: passwordSchema,
  termsAccepted: z.literal(true),
});

export const registerResponseSchema = z.strictObject({
  message: z.literal('Revisá tu email para continuar'),
});

export const verifyEmailRequestSchema = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  newPassword: passwordSchema,
});

export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;
