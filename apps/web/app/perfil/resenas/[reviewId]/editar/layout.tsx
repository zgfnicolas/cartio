import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// La página es un Client Component y no puede exportar `metadata`: la pone este layout.
export const metadata: Metadata = { title: 'Editar reseña · Cartio', robots: { index: false } };

export default function EditReviewLayout({ children }: { children: ReactNode }) {
  return children;
}
