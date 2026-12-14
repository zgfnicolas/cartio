import type { ReactNode } from 'react';
import { RequireSession } from '@/components/auth/require-session';
import { OwnerPanelShell } from '@/components/owner/owner-panel-shell';

export default async function OwnerMerchantLayout({
  params,
  children,
}: {
  params: Promise<{ merchantId: string }>;
  children: ReactNode;
}) {
  const { merchantId } = await params;
  return (
    <RequireSession>
      <OwnerPanelShell merchantId={merchantId}>{children}</OwnerPanelShell>
    </RequireSession>
  );
}
