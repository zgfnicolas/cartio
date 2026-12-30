'use client';

import { CheckCircle2, ChevronRight, QrCode, Store } from 'lucide-react';
import Link from 'next/link';

import { MerchantLogo } from '@/components/merchants/merchant-logo';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { cashierPath, ownerPanelPath } from '@/lib/routes';

import { OwnerAccess } from './owner-access';

export function OwnerMerchantPicker() {
  return (
    <OwnerAccess>
      {(owned) => (
        <main className="mx-auto flex flex-1 w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:py-12">
          <PageHeader
            title="Elegí un comercio"
            description="Seleccioná el comercio que querés administrar o entrá directo al Modo caja."
          />

          {owned.length === 0 ? (
            <EmptyState icon={<Store />} title="No tenés comercios asignados como dueño." />
          ) : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {owned.map((item) => (
                <li key={item.merchantId}>
                  {item.active ? (
                    <Card className="h-full justify-between gap-4 p-4">
                      <div className="flex items-start gap-3">
                        <MerchantLogo
                          merchant={{ id: item.merchantId, name: item.name, logoUrl: null }}
                          className="size-11 shrink-0"
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <Link
                            href={ownerPanelPath(item.merchantId)}
                            className="inline-flex min-h-11 items-center gap-1.5 font-display text-lg font-bold text-ink no-underline hover:text-blue hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                          >
                            <span className="truncate">{item.name}</span>
                            <ChevronRight
                              aria-hidden="true"
                              className="size-4 shrink-0 text-ink-muted"
                            />
                          </Link>
                          {/* RN-24: solo los comercios activos permiten entrar al panel o al Modo caja. */}
                          <Badge variant="default" className="self-start">
                            <CheckCircle2 aria-hidden="true" className="text-success" />
                            Activo
                          </Badge>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t-2 border-line-muted pt-3">
                        <Button asChild variant="secondary" className="flex-1">
                          <Link
                            href={cashierPath(item.merchantId)}
                            aria-label={`Abrir Modo caja de ${item.name}`}
                          >
                            <QrCode aria-hidden="true" />
                            <span>Modo caja</span>
                          </Link>
                        </Button>
                      </div>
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
