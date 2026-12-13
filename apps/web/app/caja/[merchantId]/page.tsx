import type { Metadata } from 'next';
import { RequireSession } from '@/components/auth/require-session';
import { CashierScreen } from '@/components/cashier/cashier-screen';

export const metadata: Metadata = { title: 'Modo caja · Cartio', robots: { index: false } };

export default async function MerchantCashierPage({
  params,
}: {
  params: Promise<{ merchantId: string }>;
}) {
  const { merchantId } = await params;
  return (
    <RequireSession>
      <CashierScreen key={merchantId} merchantId={merchantId} />
    </RequireSession>
  );
}
