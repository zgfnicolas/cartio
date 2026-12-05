import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(10, 'Usá al menos 10 caracteres')
  .refine((password) => [...password].length >= 10, 'Usá al menos 10 caracteres');

const emailSchema = z.string().trim().toLowerCase().pipe(z.email()).meta({ format: 'email' });

export const opaqueAuthTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const registerRequestSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .refine((name) => !name.includes('\0') && [...name].length <= 80, 'Revisá el nombre')
    .meta({ maxLength: 80 }),
  email: emailSchema,
  password: passwordSchema,
  termsAccepted: z.literal(true),
});

export const registerResponseSchema = z.strictObject({
  message: z.literal('Revisá tu email para continuar'),
});

export const resendVerificationRequestSchema = z.strictObject({}).optional();

export const verifyEmailRequestSchema = z.strictObject({
  token: opaqueAuthTokenSchema,
  newPassword: passwordSchema,
});

export const forgotPasswordRequestSchema = z.strictObject({ email: emailSchema });
export const resetPasswordRequestSchema = verifyEmailRequestSchema;
export const forgotPasswordResponseSchema = z.strictObject({
  message: z.literal('Si el email corresponde a una cuenta, te vamos a enviar un enlace'),
});

export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

export const loginRequestSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1),
});

export const sessionResponseSchema = z.strictObject({ accessToken: z.string().min(1) });

export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
