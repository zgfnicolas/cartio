'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { SideNav } from '@/components/navigation/side-nav';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { adminPanelDestinations, panelItems } from '@/lib/navigation/destinations';
export function AdminShell({ children }: { children: ReactNode }) {
  const user = useCurrentUser();
  const pathname = usePathname();
  if (user.isError)
    return (
      <main role="alert" className="p-6">
        No pudimos cargar tu sesión.
      </main>
    );
  if (!user.data)
    return (
      <main role="status" className="p-6">
        Cargando…
      </main>
    );
  if (user.data.role !== 'admin')
    return <main className="p-6">No tenés acceso a la administración.</main>;
  const items = panelItems(adminPanelDestinations, pathname);
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <div className="hidden md:flex">
        <SideNav
          title="Administración"
          subtitle={user.data.name}
          items={items}
          footer={<Link href="/perfil">Volver a mi perfil</Link>}
        />
      </div>
      <nav aria-label="Administración" className="flex gap-4 border-b-2 p-4 md:hidden">
        {items.map((item) => (
          <Link
            key={item.id}
            className="flex min-h-11 items-center"
            href={item.href}
            aria-current={item.current ? 'page' : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <main className="min-w-0 flex-1 p-6">{children}</main>
    </div>
  );
}
