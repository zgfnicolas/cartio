import type { Metadata } from 'next';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { routes } from '@/lib/routes';

// 404 de las rutas que no existen y de `notFound()`. Sin este archivo, Next usa su página por
// defecto, en inglés y con estilos en línea que la CSP bloquea (src/lib/security-headers.ts).
// Next agrega `noindex` solo a las respuestas 404.
export const metadata: Metadata = {
  title: 'Página no encontrada · Cartio',
};

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-120 flex-col justify-center gap-6 px-4 py-12">
      <p
        aria-hidden="true"
        className="font-display text-display font-extrabold tracking-tight text-ink-muted"
      >
        404
      </p>
      <h1 className="font-display text-h1 font-extrabold tracking-tight">
        No encontramos esta página
      </h1>
      <Card className="flex flex-col gap-4">
        <p>Puede que el enlace esté mal escrito o que la página ya no exista.</p>
        <Button asChild className="self-start">
          <Link href={routes.home}>Volver al inicio</Link>
        </Button>
      </Card>
    </main>
  );
}
