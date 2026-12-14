import { z } from 'zod';
import { emailSchema } from './auth.ts';

export const addMerchantStaffRequestSchema = z.strictObject({ email: emailSchema });

export const merchantStaffMemberSchema = z.strictObject({
  userId: z.uuid(),
  name: z.string(),
  email: z.email(),
  since: z.iso.datetime(),
});

export const merchantStaffListResponseSchema = z.strictObject({
  staff: z.array(merchantStaffMemberSchema),
  // RNF-08: búsquedas por email que le quedan al dueño en la hora en curso.
  lookupsRemaining: z.number().int().min(0),
});

export type MerchantStaffMember = z.infer<typeof merchantStaffMemberSchema>;
export type MerchantStaffListResponse = z.infer<typeof merchantStaffListResponseSchema>;
