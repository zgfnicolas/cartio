import { z } from 'zod';
import { emailSchema } from './auth.ts';

export const addMerchantStaffRequestSchema = z.strictObject({ email: emailSchema });

export const merchantStaffMemberSchema = z.strictObject({
  userId: z.uuid(),
  name: z.string(),
  email: z.email(),
});

export const merchantStaffListResponseSchema = z.strictObject({
  staff: z.array(merchantStaffMemberSchema),
});

export type MerchantStaffMember = z.infer<typeof merchantStaffMemberSchema>;
