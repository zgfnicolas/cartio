import type { Metadata } from 'next';
import { AdminModerationScreen } from '@/components/admin/admin-moderation-screen';

export const metadata: Metadata = { title: 'Denuncias · Cartio', robots: { index: false } };

export default function Page() {
  return <AdminModerationScreen />;
}
