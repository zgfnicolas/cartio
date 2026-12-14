import type { Metadata } from 'next';
import { OwnerMenuSection } from '@/components/owner/owner-menu-section';

export const metadata: Metadata = { title: 'Menú · Cartio', robots: { index: false } };

export default async function OwnerMenuPage({
  params,
}: {
  params: Promise<{ merchantId: string }>;
}) {
  const { merchantId } = await params;
  return <OwnerMenuSection merchantId={merchantId.toLowerCase()} />;
}
