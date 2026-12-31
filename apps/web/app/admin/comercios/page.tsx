import type { Metadata } from 'next';
import { AdminMerchantList } from '@/components/admin/admin-merchant-list';
export const metadata: Metadata = {
  title: 'Comercios (administración) · Cartio',
  robots: { index: false },
};

export default function Page() {
  return <AdminMerchantList />;
}
