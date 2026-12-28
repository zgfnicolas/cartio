'use client';

import { ChevronRight, Store } from 'lucide-react';
import Link from 'next/link';

import { Banner } from '@/components/ui/banner';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { ownerPanelPath } from '@/lib/routes';

import { OwnerAccess } from './owner-access';

export function OwnerMerchantPicker() {
  return (
    <OwnerAccess>
      {(owned) => (
        <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:py-12">
          <PageHeader
            title="Elegí un comercio"
            description="Seleccioná el comercio que querés administrar."
          />

          {owned.length === 0 ? (
            <EmptyState icon={<Store />} title="No tenés comercios asignados como dueño." />
          ) : (
            <ul className="flex flex-col gap-3">
              {owned.map((item) => (
                <li key={item.merchantId}>
                  {item.active ? (
                    <Card asChild interactive className="p-0">
                      <Link
                        href={ownerPanelPath(item.merchantId)}
                        className="flex min-h-16 items-center gap-3.5 px-4 py-3"
                      >
                        <span
                          aria-hidden="true"
                          className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm border-2 border-ink bg-orange-soft text-ink"
                        >
                          <Store className="size-5" />
                        </span>
                        <span className="min-w-0 flex-1 font-display text-lg font-bold text-ink">
                          {item.name}
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className="size-5 shrink-0 text-ink-muted"
                        />
                      </Link>
                    </Card>
                  ) : (
                    <Banner
                      tone="warning"
                      title={`${item.name} · Comercio desactivado`}
                      announce={false}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </main>
      )}
    </OwnerAccess>
  );
}
