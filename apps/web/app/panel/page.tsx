import type { Metadata } from 'next';
import { RequireSession } from '@/components/auth/require-session';
import { OwnerMerchantPicker } from '@/components/owner/owner-merchant-picker';

export const metadata: Metadata = { title: 'Panel del dueño · Cartio', robots: { index: false } };

export default function OwnerPanelPage() {
  return (
    <RequireSession>
      <OwnerMerchantPicker />
    </RequireSession>
  );
}
