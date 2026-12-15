import { AdminMerchantForm } from '@/components/admin/admin-merchant-form';
export default async function Page({ params }: { params: Promise<{ merchantId: string }> }) {
  const { merchantId } = await params;
  return <AdminMerchantForm merchantId={merchantId} />;
}
