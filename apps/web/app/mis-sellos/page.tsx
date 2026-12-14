import type { Metadata } from 'next';

import { RequireSession } from '@/components/auth/require-session';
import { MyStampsScreen } from '@/components/stamps/my-stamps-screen';

export const metadata: Metadata = {
  title: 'Mis sellos · Cartio',
  robots: { index: false },
};

export default function MyStampsPage() {
  return (
    <main className="mx-auto flex w-full max-w-120 flex-1 flex-col gap-6 px-4 py-6 sm:py-8">
      <RequireSession>
        <MyStampsScreen />
      </RequireSession>
    </main>
  );
}
