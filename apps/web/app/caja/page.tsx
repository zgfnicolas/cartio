import type { Metadata } from 'next';
import { RequireSession } from '@/components/auth/require-session';
import { CashierScreen } from '@/components/cashier/cashier-screen';

export const metadata: Metadata = { title: 'Modo caja · Cartio', robots: { index: false } };

export default function CashierPage() {
  return (
    <RequireSession>
      <CashierScreen />
    </RequireSession>
  );
}
