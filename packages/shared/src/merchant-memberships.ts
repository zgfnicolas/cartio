import { z } from 'zod';

export const merchantMembershipsQuerySchema = z.strictObject({});

export const merchantMembershipSchema = z.strictObject({
  merchantId: z.uuid(),
  name: z.string().min(1),
  role: z.enum(['owner', 'staff']),
  active: z.boolean(),
});

export const merchantMembershipsResponseSchema = z.strictObject({
  items: z.array(merchantMembershipSchema),
});

export type MerchantMembership = z.infer<typeof merchantMembershipSchema>;
