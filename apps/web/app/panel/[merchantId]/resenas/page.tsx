import type { Metadata } from 'next';
import { OwnerReviews } from '@/components/owner/owner-reviews';

export const metadata: Metadata = {
  title: 'Reseñas · Cartio',
  robots: { index: false },
};

export default async function OwnerReviewsPage({
  params,
}: {
  params: Promise<{ merchantId: string }>;
}) {
  const { merchantId } = await params;
  return <OwnerReviews key={merchantId} merchantId={merchantId} />;
}
