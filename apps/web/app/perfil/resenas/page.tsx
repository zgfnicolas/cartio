import type { Metadata } from 'next';
import { MyReviewsScreen } from '@/components/reviews/my-reviews-screen';

export const metadata: Metadata = { title: 'Mis reseñas · Cartio', robots: { index: false } };

export default function MyReviewsPage() {
  return <MyReviewsScreen />;
}
