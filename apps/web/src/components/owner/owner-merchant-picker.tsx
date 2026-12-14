'use client';

import Link from 'next/link';

import { ownerPanelPath } from '@/lib/routes';

import { OwnerAccess } from './owner-access';

export function OwnerMerchantPicker() {
  return (
    <OwnerAccess>
      {(owned) => (
        <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
          <h1 className="font-display text-3xl font-bold">Elegí un comercio</h1>
          {owned.length === 0 && <p>No tenés comercios asignados como dueño.</p>}
          {owned.map((item) =>
            item.active ? (
              <Link
                key={item.merchantId}
                href={ownerPanelPath(item.merchantId)}
                className="rounded-md border-2 border-ink bg-paper p-4 font-semibold"
              >
                {item.name}
              </Link>
            ) : (
              <p key={item.merchantId}>{item.name} · Comercio desactivado</p>
            ),
          )}
        </main>
      )}
    </OwnerAccess>
  );
}
