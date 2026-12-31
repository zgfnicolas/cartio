import { z } from 'zod';
import { userNameSchema } from './profile.ts';

export const passwordSchema = z
  .string()
  .min(10, 'Usá al menos 10 caracteres')
  .refine((password) => [...password].length >= 10, 'Usá al menos 10 caracteres');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email())
  .meta({ format: 'email' });

export const opaqueAuthTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const registerRequestSchema = z.strictObject({
  name: userNameSchema,
  email: emailSchema,
  termsAccepted: z.literal(true),
});

export const registerResponseSchema = z.strictObject({
  message: z.literal('Revisá tu email para continuar'),
});

// RN-22: el reenvío es público y va por email, como la recuperación.
export const resendVerificationRequestSchema = z.strictObject({ email: emailSchema });

export const verifyEmailRequestSchema = z.strictObject({
  token: opaqueAuthTokenSchema,
  newPassword: passwordSchema,
});

// RN-22: la web inicia sesión con este email y la contraseña recién elegida.
export const verifyEmailResponseSchema = z.strictObject({ email: emailSchema });

// RN-46: cambio de contraseña con la sesión iniciada. La confirmación de la nueva existe solo en la web.
export const changePasswordRequestSchema = z.strictObject({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
  signOutOtherSessions: z.boolean(),
});

export const forgotPasswordRequestSchema = z.strictObject({ email: emailSchema });
export const resetPasswordRequestSchema = z.strictObject({
  token: opaqueAuthTokenSchema,
  newPassword: passwordSchema,
});
export const forgotPasswordResponseSchema = z.strictObject({
  message: z.literal('Si el email corresponde a una cuenta, te vamos a enviar un enlace'),
});

export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

export const loginRequestSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1),
});

export const sessionResponseSchema = z.strictObject({ accessToken: z.string().min(1) });

export const DEMO_ROLES = ['customer', 'staff', 'owner'] as const;
export const demoRoleSchema = z.enum(DEMO_ROLES);
export type DemoRole = z.infer<typeof demoRoleSchema>;

export const demoLoginRequestSchema = z.strictObject({
  role: demoRoleSchema,
});
export type DemoLoginRequest = z.infer<typeof demoLoginRequestSchema>;

export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;
export type VerifyEmailResponse = z.infer<typeof verifyEmailResponseSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
