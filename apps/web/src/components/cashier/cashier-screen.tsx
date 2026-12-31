'use client';

import { merchantMembershipSchema } from '@cartio/shared';
import { ArrowLeftRight, CheckCircle2, ChevronRight, LayoutDashboard, QrCode } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ComponentType } from 'react';
import { MerchantLogo } from '@/components/merchants/merchant-logo';
import type { QrCameraScannerProps } from '@/components/stamps/qr-camera-scanner';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { useMerchantMemberships } from '@/lib/cashier/use-merchant-memberships';
import { useNavigationLock } from '@/lib/navigation/navigation-lock';
import { cashierPath, ownerPanelPath, routes } from '@/lib/routes';
import { CashierCheckout } from './cashier-checkout';
import { CashierRedemptions } from './cashier-redemptions';

type Props = { merchantId?: string; Scanner?: ComponentType<QrCameraScannerProps> };

function accessDenied(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

export function CashierScreen({ merchantId, Scanner }: Props) {
  const [redemptionsOpen, setRedemptionsOpen] = useState(false);
  const [deliveryPending, setDeliveryPending] = useState(false);
  const { setLocked } = useNavigationLock();
  useEffect(() => () => setLocked(false), [setLocked]);
  const handleDeliveryPendingChange = (pending: boolean) => {
    setDeliveryPending(pending);
    setLocked(pending);
  };
  const user = useCurrentUser();
  const profile = user.data;
  const canOperate = profile?.role === 'customer' && profile.emailVerified;
  const memberships = useMerchantMemberships(canOperate);
  const parsedId = merchantMembershipSchema.shape.merchantId.safeParse(merchantId);
  const selected = parsedId.success
    ? memberships.data?.items.find((item) => item.merchantId === parsedId.data.toLowerCase())
    : undefined;
  const isPicker = merchantId === undefined;

  return (
    <main className="flex flex-1 flex-col bg-cream text-ink">
      {/* RN-07: mientras hay una entrega de canje en curso, TopNav se oculta y queda esta barra compacta sin Salir. */}
      {deliveryPending && (
        <header className="border-b-3 border-orange bg-ink px-4 py-3 text-cream sm:px-6">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
            <div className="min-w-0">
              {selected && (
                <p className="font-display text-lg font-extrabold wrap-break-word text-cream">
                  {selected.name}
                </p>
              )}
              <p className="font-mono text-xs text-cream/80">
                Modo caja · Entrega de canje en curso
              </p>
            </div>
          </div>
        </header>
      )}
      <div
        className={
          isPicker
            ? 'mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6'
            : 'mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6'
        }
      >
        {user.isError && (!profile || accessDenied(user.error)) ? (
          <>
            <h1 className="font-display text-2xl font-extrabold">Modo caja</h1>
            <Banner tone="error" title="No pudimos cargar tu sesión." />
            <Button size="cashier" onClick={() => void user.refetch()}>
              Reintentar
            </Button>
          </>
        ) : !profile || (canOperate && memberships.isPending) ? (
          <div role="status" aria-busy="true">
            <h1 className="sr-only">Cargando Modo caja…</h1>
            <Skeleton className="h-24 w-full" />
          </div>
        ) : !canOperate ? (
          <>
            <h1 className="font-display text-2xl font-extrabold">Modo caja</h1>
            <Banner
              tone="warning"
              title={
                profile.role === 'admin'
                  ? 'Esta cuenta no puede operar en caja.'
                  : 'Verificá tu email para usar el Modo caja.'
              }
            />
          </>
        ) : memberships.isError && (!memberships.data || accessDenied(memberships.error)) ? (
          <>
            <h1 className="font-display text-2xl font-extrabold">Modo caja</h1>
            <Banner tone="error" title="No pudimos cargar tus comercios." />
            <Button size="cashier" onClick={() => void memberships.refetch()}>
              Reintentar
            </Button>
          </>
        ) : merchantId !== undefined ? (
          !selected?.active ? (
            <>
              <h1 className="font-display text-2xl font-extrabold">Modo caja</h1>
              <Banner
                tone="warning"
                title={
                  selected ? 'Este comercio está desactivado.' : 'No tenés acceso a este comercio.'
                }
              />
              <Button asChild size="cashier" variant="secondary">
                <Link href={routes.cashier}>Ver mis comercios</Link>
              </Button>
            </>
          ) : (
            <>
              {!deliveryPending && (
                <Card className="flex-col gap-3 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <MerchantLogo
                      merchant={{ id: selected.merchantId, name: selected.name, logoUrl: null }}
                      className="size-11 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-display text-lg font-extrabold wrap-break-word text-ink">
                        {selected.name}
                      </p>
                      <p className="inline-flex items-center gap-1.5 font-mono text-xs text-ink-muted">
                        <span
                          aria-hidden="true"
                          className="inline-block size-2 shrink-0 rounded-full bg-success"
                        />
                        <span>En caja · {profile.name}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild variant="secondary">
                      <Link href={routes.cashier}>
                        <ArrowLeftRight aria-hidden="true" />
                        <span>Cambiar de comercio</span>
                      </Link>
                    </Button>
                    {selected.role === 'owner' && (
                      <Button asChild variant="secondary">
                        <Link href={ownerPanelPath(selected.merchantId)}>
                          <LayoutDashboard aria-hidden="true" />
                          <span>Ir al panel</span>
                        </Link>
                      </Button>
                    )}
                  </div>
                </Card>
              )}
              {redemptionsOpen ? (
                <CashierRedemptions
                  key={selected.merchantId}
                  merchantId={selected.merchantId}
                  onExit={() => {
                    handleDeliveryPendingChange(false);
                    setRedemptionsOpen(false);
                  }}
                  onDeliveryPendingChange={handleDeliveryPendingChange}
                  onAccessLost={() => {
                    void user.refetch();
                    void memberships.refetch();
                  }}
                />
              ) : (
                <CashierCheckout
                  key={selected.merchantId}
                  merchantId={selected.merchantId}
                  operatorName={profile.name}
                  onOpenRedemptions={() => setRedemptionsOpen(true)}
                  {...(Scanner ? { Scanner } : {})}
                  onAccessLost={() => {
                    void user.refetch();
                    void memberships.refetch();
                  }}
                />
              )}
            </>
          )
        ) : (
          <>
            <PageHeader
              title="Modo caja"
              description="Elegí el comercio donde vas a operar en mostrador."
            />
            {memberships.data?.items.length ? (
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-label="Tus comercios">
                {memberships.data.items.map((item) => (
                  <li key={item.merchantId}>
                    {item.active ? (
                      <Card className="h-full justify-between gap-4 p-4">
                        <div className="flex items-start gap-3">
                          <MerchantLogo
                            merchant={{ id: item.merchantId, name: item.name, logoUrl: null }}
                            className="size-11 shrink-0"
                          />
                          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <Link
                              href={cashierPath(item.merchantId)}
                              className="inline-flex min-h-11 items-center gap-1.5 font-display text-lg font-bold text-ink no-underline hover:text-blue hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                            >
                              <span className="truncate">{item.name}</span>
                              <ChevronRight
                                aria-hidden="true"
                                className="size-4 shrink-0 text-ink-muted"
                              />
                            </Link>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="tag">
                                {item.role === 'owner' ? 'Dueño' : 'Empleado'}
                              </Badge>
                              {/* RN-24: solo los comercios activos pueden operar en Modo caja. */}
                              <Badge variant="default">
                                <CheckCircle2 aria-hidden="true" className="text-success" />
                                Activo
                              </Badge>
                            </div>
                          </div>
                        </div>

                        <div className="border-t-2 border-line-muted pt-3">
                          <Button asChild variant="secondary" className="w-full">
                            <Link
                              href={cashierPath(item.merchantId)}
                              aria-label={`Abrir caja de ${item.name}`}
                            >
                              <QrCode aria-hidden="true" />
                              <span>Abrir caja</span>
                            </Link>
                          </Button>
                        </div>
                      </Card>
                    ) : (
                      <Banner tone="warning" title={item.name} announce={false}>
                        Comercio desactivado
                      </Banner>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Tu cuenta no está asignada a ningún comercio.</p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
