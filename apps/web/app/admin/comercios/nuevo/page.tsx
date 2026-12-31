import type { Metadata } from 'next';
import { AdminMerchantForm } from '@/components/admin/admin-merchant-form';
export const metadata: Metadata = { title: 'Nuevo comercio · Cartio', robots: { index: false } };

export default function Page() {
  return <AdminMerchantForm />;
}
