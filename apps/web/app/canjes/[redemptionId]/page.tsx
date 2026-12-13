import type { Metadata } from 'next';

import { RequireSession } from '@/components/auth/require-session';
import { RedemptionScreen } from '@/components/redemptions/redemption-screen';

export const metadata: Metadata = {
  title: 'Canje · Cartio',
  robots: { index: false },
};

type RedemptionPageProps = {
  params: Promise<{ redemptionId: string }>;
};

export default async function RedemptionPage({ params }: RedemptionPageProps) {
  const { redemptionId } = await params;

  return (
    <main className="mx-auto flex w-full max-w-120 flex-1 flex-col gap-6 px-4 py-6 sm:py-8">
      <RequireSession>
        <RedemptionScreen key={redemptionId} redemptionId={redemptionId} />
      </RequireSession>
    </main>
  );
}
