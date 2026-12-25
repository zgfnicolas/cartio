import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import type { SessionRole } from '@/lib/navigation/session-role';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

const roles: Record<SessionRole, { label: string; access?: { href: string; name: string } }> = {
  customer: { label: 'Cliente' },
  admin: { label: 'Admin' },
  owner: {
    label: 'Dueño',
    access: { href: routes.ownerPanel, name: 'Dueño: ir al panel del dueño' },
  },
  staff: { label: 'Empleado', access: { href: routes.cashier, name: 'Empleado: ir al Modo caja' } },
};

/** Etiqueta del rol de la sesión (#369). La de dueño y la de empleado llevan a lo suyo. */
export function RoleBadge({ role, className }: { role: SessionRole; className?: string }) {
  const { label, access } = roles[role];
  if (!access) return <Badge className={cn('shrink-0', className)}>{label}</Badge>;
  return (
    <Link
      href={access.href}
      aria-label={access.name}
      className={cn('inline-flex min-h-11 shrink-0 items-center rounded-sm', className)}
    >
      <Badge className="bg-blue-soft underline underline-offset-2">{label}</Badge>
    </Link>
  );
}
