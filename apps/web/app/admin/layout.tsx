import type { ReactNode } from 'react';
import { RequireSession } from '@/components/auth/require-session';
import { AdminShell } from '@/components/admin/admin-shell';
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <RequireSession>
      <AdminShell>{children}</AdminShell>
    </RequireSession>
  );
}
