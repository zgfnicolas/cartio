import type { Metadata } from 'next';
import { RequireSession } from '@/components/auth/require-session';
import { OwnerProfileScreen } from '@/components/owner/owner-profile-screen';

export const metadata: Metadata = { title: 'Panel del dueño · Cartio', robots: { index: false } };

export default function OwnerPanelPage() {
  return (
    <RequireSession>
      <OwnerProfileScreen />
    </RequireSession>
  );
}
