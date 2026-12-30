'use client';

import { ArrowLeftRight, ExternalLink, QrCode, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { MerchantLogo } from '@/components/merchants/merchant-logo';
import { SideNav } from '@/components/navigation/side-nav';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { ownerPanelDestinations, panelItems } from '@/lib/navigation/destinations';
import { useOwnerProfile } from '@/lib/owner/use-owner-profile';
import { cashierPath, merchantPath, routes } from '@/lib/routes';

import { OwnerAccess } from './owner-access';
import { OwnerBottomNav } from './owner-bottom-nav';

const secondaryNavLinkClass =
  'flex min-h-11 items-center gap-2.5 rounded-md border-2 border-line-muted bg-cream px-3 py-2 font-sans text-sm font-semibold text-ink no-underline transition-colors hover:border-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';

const compactSecondaryLinkClass =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-2 border-line-muted bg-cream text-ink transition-colors hover:border-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';

/**
 * Panel del dueño de un comercio (docs/screens.md › Navegación): el panel lateral (en el celular, la
 * barra inferior) y la pantalla.
 * Quien no es dueño del comercio de la URL, o si está desactivado (RN-24), no ve ninguno de los dos.
 */
export function OwnerPanelShell({
  merchantId,
  children,
}: {
  merchantId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();

  return (
    <OwnerAccess>
      {(owned) => {
        const merchant = owned.find((item) => item.merchantId === merchantId.toLowerCase());
        if (!merchant?.active) {
          return (
            <main className="mx-auto flex flex-1 w-full max-w-2xl flex-col items-start gap-4 px-4 py-8">
              <Banner
                tone="warning"
                announce={false}
                title={
                  merchant ? 'Este comercio está desactivado.' : 'No tenés acceso a este comercio.'
                }
              />
              <Button asChild variant="secondary">
                <Link href={routes.ownerPanel}>Ver mis comercios</Link>
              </Button>
            </main>
          );
        }

        return (
          <OwnerMerchantWorkspace
            merchantId={merchantId}
            merchantName={merchant.name}
            pathname={pathname}
          >
            {children}
          </OwnerMerchantWorkspace>
        );
      }}
    </OwnerAccess>
  );
}

/**
 * Se monta únicamente después de verificar que la persona es dueña y el comercio está activo
 * (`RN-21`, `RN-24`), evitando disparar `GET /owner-profile` en accesos rechazados.
 */
function OwnerMerchantWorkspace({
  merchantId,
  merchantName,
  pathname,
  children,
}: {
  merchantId: string;
  merchantName: string;
  pathname: string;
  children: ReactNode;
}) {
  const { profile } = useOwnerProfile(merchantId);
  const logoUrl = profile.data?.logoUrl ?? null;
  const slug = profile.data?.slug;
  const openNow = profile.data?.openNow;
  const items = panelItems(ownerPanelDestinations(merchantId), pathname);

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <div className="hidden md:flex">
        <SideNav
          title="Panel del dueño"
          collapsible
          header={
            <div className="flex items-center gap-3 rounded-md border-2 border-ink bg-cream p-3 shadow-sm">
              <MerchantLogo
                merchant={{ id: merchantId, name: merchantName, logoUrl }}
                className="size-11"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="min-w-0 font-display text-sm leading-snug font-extrabold wrap-break-word text-ink">
                  {merchantName}
                </p>
                {/* RN-41: estado abierto/cerrado calculado por el servidor con los horarios del comercio. */}
                {openNow !== undefined && (
                  <Badge variant={openNow ? 'open' : 'closed'} className="self-start">
                    {openNow ? 'Abierto ahora' : 'Cerrado'}
                  </Badge>
                )}
              </div>
            </div>
          }
          collapsedHeader={
            <MerchantLogo
              merchant={{ id: merchantId, name: merchantName, logoUrl }}
              className="size-10"
            />
          }
          items={items}
          footer={
            <>
              <Button asChild variant="secondary" className="w-full justify-start">
                <Link href={cashierPath(merchantId)}>
                  <QrCode aria-hidden="true" className="size-4 shrink-0" />
                  <span>Abrir Modo caja</span>
                </Link>
              </Button>
              {slug && (
                <Link href={merchantPath(slug)} className={secondaryNavLinkClass}>
                  <ExternalLink aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                  <span>Ver ficha pública</span>
                </Link>
              )}
              <Link href={routes.ownerPanel} className={secondaryNavLinkClass}>
                <ArrowLeftRight aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                <span>Cambiar de comercio</span>
              </Link>
              <Link href={routes.profile} className={secondaryNavLinkClass}>
                <UserRound aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                <span>Volver a mi perfil</span>
              </Link>
            </>
          }
          collapsedFooter={
            <>
              <Link
                href={cashierPath(merchantId)}
                aria-label="Abrir Modo caja"
                title="Abrir Modo caja"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-2 border-ink bg-paper text-ink transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
              >
                <QrCode aria-hidden="true" className="size-5" />
              </Link>
              {slug && (
                <Link
                  href={merchantPath(slug)}
                  aria-label="Ver ficha pública"
                  title="Ver ficha pública"
                  className={compactSecondaryLinkClass}
                >
                  <ExternalLink aria-hidden="true" className="size-5" />
                </Link>
              )}
              <Link
                href={routes.ownerPanel}
                aria-label="Cambiar de comercio"
                title="Cambiar de comercio"
                className={compactSecondaryLinkClass}
              >
                <ArrowLeftRight aria-hidden="true" className="size-5" />
              </Link>
              <Link
                href={routes.profile}
                aria-label="Volver a mi perfil"
                title="Volver a mi perfil"
                className={compactSecondaryLinkClass}
              >
                <UserRound aria-hidden="true" className="size-5" />
              </Link>
            </>
          }
        />
      </div>
      <div
        role="region"
        aria-label="Comercio activo"
        className="no-print flex items-center gap-3 border-b-2 border-ink bg-paper px-4 py-3 shadow-sm md:hidden"
      >
        <MerchantLogo
          merchant={{ id: merchantId, name: merchantName, logoUrl }}
          className="size-9"
        />
        <p className="min-w-0 flex-1 truncate font-display text-lg font-extrabold text-ink">
          {merchantName}
        </p>
      </div>
      <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 py-6 lg:px-8 lg:py-7">
        {children}
      </main>
      <OwnerBottomNav merchantId={merchantId} slug={slug} items={items} />
    </div>
  );
}
