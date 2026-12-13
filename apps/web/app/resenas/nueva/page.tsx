import type { Metadata } from 'next';
import { ReviewCreateScreen } from '@/components/reviews/review-create-screen';

export const metadata: Metadata = {
  title: 'Escribir una reseña · Cartio',
  robots: { index: false },
};

export default function NewReviewPage() {
  return <ReviewCreateScreen />;
}
