import type { Metadata } from 'next';
import { OwnerStaffScreen } from '@/components/owner/owner-staff-screen';

export const metadata: Metadata = { title: 'Empleados · Cartio', robots: { index: false } };

export default async function OwnerStaffPage({
  params,
}: {
  params: Promise<{ merchantId: string }>;
}) {
  const { merchantId } = await params;
  return <OwnerStaffScreen merchantId={merchantId} />;
}
