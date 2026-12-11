import type { Metadata } from 'next';

import { RequireSession } from '@/components/auth/require-session';
import { FavoritesScreen } from '@/components/favorites/favorites-screen';

export const metadata: Metadata = {
  title: 'Favoritos · Cartio',
  robots: { index: false },
};

export default function FavoritesPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:py-8">
      <RequireSession>
        <FavoritesScreen />
      </RequireSession>
    </main>
  );
}
