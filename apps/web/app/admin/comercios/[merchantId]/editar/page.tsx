import type { Metadata } from 'next';
import { AdminMerchantForm } from '@/components/admin/admin-merchant-form';
export const metadata: Metadata = { title: 'Editar comercio · Cartio', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ merchantId: string }> }) {
  const { merchantId } = await params;
  return <AdminMerchantForm merchantId={merchantId} />;
}
