import type { Metadata } from 'next';
import { RequireSession } from '@/components/auth/require-session';
import { OwnerProfileScreen } from '@/components/owner/owner-profile-screen';

export const metadata: Metadata = { title: 'Menú · Cartio', robots: { index: false } };

export default async function OwnerMenuPage({
  params,
}: {
  params: Promise<{ merchantId: string }>;
}) {
  const { merchantId } = await params;
  return (
    <RequireSession>
      <OwnerProfileScreen merchantId={merchantId} section="menu" />
    </RequireSession>
  );
}
