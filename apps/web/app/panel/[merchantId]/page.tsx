import type { Metadata } from 'next';
import { OwnerProfileScreen } from '@/components/owner/owner-profile-screen';

export const metadata: Metadata = { title: 'Perfil y horarios · Cartio', robots: { index: false } };

export default async function OwnerMerchantPage({
  params,
}: {
  params: Promise<{ merchantId: string }>;
}) {
  const { merchantId } = await params;
  return <OwnerProfileScreen merchantId={merchantId} />;
}
