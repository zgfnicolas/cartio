import { z } from 'zod';

export const USER_SESSION_STATUSES = ['active', 'closed', 'expired'] as const;
export const userSessionStatusSchema = z.enum(USER_SESSION_STATUSES);
export type UserSessionStatus = z.infer<typeof userSessionStatusSchema>;

/** Un inicio de sesión en un dispositivo (GLOSSARY: Session). */
export const userSessionSchema = z.strictObject({
  id: z.uuid(),
  /** `null` si la sesión no informó un navegador reconocible. */
  browser: z.string().nullable(),
  os: z.string().nullable(),
  startedAt: z.iso.datetime(),
  lastActiveAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  status: userSessionStatusSchema,
  current: z.boolean(),
});
export type UserSession = z.infer<typeof userSessionSchema>;

export const userSessionListResponseSchema = z.strictObject({
  items: z.array(userSessionSchema),
  /** Cuenta de demo que usan varias personas: solo se ve la sesión actual. */
  sharedAccount: z.boolean(),
});
export type UserSessionListResponse = z.infer<typeof userSessionListResponseSchema>;

export const userSessionParamsSchema = z.strictObject({ sessionId: z.uuid() });
export const revokeOtherSessionsRequestSchema = z.strictObject({}).optional();
