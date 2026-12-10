import type { Metadata } from 'next';
import Link from 'next/link';

import { RequireSession } from '@/components/auth/require-session';
import { FavoritesScreen } from '@/components/favorites/favorites-screen';
import { routes } from '@/lib/routes';

export const metadata: Metadata = {
  title: 'Favoritos · Cartio',
  robots: { index: false },
};

export default function FavoritesPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:py-8">
      <nav aria-label="Navegación de favoritos">
        <Link
          href={routes.home}
          className="font-sans text-sm font-semibold text-blue underline underline-offset-4"
        >
          Volver al inicio
        </Link>
      </nav>
      <RequireSession>
        <FavoritesScreen />
      </RequireSession>
    </main>
  );
}
