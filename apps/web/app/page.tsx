import Link from 'next/link';

import { UserNav } from '@/components/auth/user-nav';
import { routes } from '@/lib/routes';

// Inicio provisorio para ver los tokens del sistema de diseño: lo reemplaza el listado de
// comercios (#75). `UserNav` es el acceso del Usuario hasta que haya navegación (#73). El pie
// enlaza a los términos (plan #72, decisión 11).
export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <main className="mx-auto flex w-full max-w-120 flex-1 flex-col justify-center gap-6 px-4 py-12">
        <UserNav />
        <h1 className="font-display text-display font-extrabold tracking-tight">cartio</h1>
        <p className="text-lg text-ink-muted">
          Menús, sellos y reseñas de los comercios de tu barrio.
        </p>
        <section className="rounded-md border-2 border-ink bg-paper p-4 shadow-md">
          <h2 className="font-display text-xl font-bold">Muy pronto</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Estamos armando la app. Volvé en unos días para encontrar comercios cerca tuyo.
          </p>
        </section>
      </main>
      <footer className="mx-auto w-full max-w-120 px-4 pb-8">
        <Link
          href={routes.terms}
          className="font-sans text-sm font-semibold text-blue underline underline-offset-4"
        >
          Términos y privacidad
        </Link>
      </footer>
    </div>
  );
}
