'use client';

import {
  ArrowLeft,
  CreditCard,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  Star,
} from 'lucide-react';
import Link from 'next/link';

import { FavoriteButton } from '@/components/favorites/favorite-button';
import { FavoritesReadError } from '@/components/favorites/favorites-read-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import {
  MERCHANT_PAYMENT_METHOD_LABELS,
  MERCHANT_SERVICE_LABELS,
  MERCHANT_TYPE_LABELS,
  buildPhoneHref,
  buildWhatsappHref,
  formatPriceRange,
  formatPriceRangeLabel,
  formatScore,
} from '@/lib/merchant-profile/format';
import { useMerchantMenu, useMerchantProfile } from '@/lib/merchant-profile/use-merchant-profile';
import { useMerchantReviews } from '@/lib/merchant-profile/use-merchant-reviews';
import { routes } from '@/lib/routes';

import { MerchantHoursList } from './merchant-hours-list';
import { MerchantMenuSection } from './merchant-menu-section';
import { MerchantProfileSkeleton } from './merchant-profile-skeleton';
import { MerchantReviewsSection } from './merchant-reviews-section';

export type MerchantProfileScreenProps = {
  slug: string;
};

export function MerchantProfileScreen({ slug }: MerchantProfileScreenProps) {
  const profileQuery = useMerchantProfile(slug);
  const menuQuery = useMerchantMenu(slug);
  const reviewsQuery = useMerchantReviews(slug);

  if (profileQuery.isPending) {
    return <MerchantProfileSkeleton />;
  }

  // RN-24: un comercio inexistente o desactivado responde 404 (en perfil, menú o reseñas).
  const isNotFound =
    (profileQuery.isError &&
      profileQuery.error instanceof ApiError &&
      profileQuery.error.status === 404) ||
    (menuQuery.isError && menuQuery.error instanceof ApiError && menuQuery.error.status === 404) ||
    (reviewsQuery.isError &&
      reviewsQuery.error instanceof ApiError &&
      reviewsQuery.error.status === 404);

  if (isNotFound) {
    return (
      <Card className="items-start gap-3">
        <h1 className="font-display text-2xl font-extrabold">No encontramos este comercio</h1>
        <p className="text-sm text-ink-muted">
          Puede que el enlace esté mal o que este comercio ya no esté publicado en Cartio.
        </p>
        <Button asChild variant="secondary">
          <Link href={routes.home}>Volver al inicio</Link>
        </Button>
      </Card>
    );
  }

  if (profileQuery.isError) {
    return (
      <Card role="alert" className="items-start gap-3">
        <h1 className="font-display text-xl font-bold">No pudimos cargar este comercio</h1>
        <p className="text-sm text-ink-muted">
          {profileQuery.error instanceof ApiError
            ? profileQuery.error.message
            : errorMessage('internal_error', 500)}
        </p>
        <Button variant="secondary" onClick={() => void profileQuery.refetch()}>
          Reintentar
        </Button>
      </Card>
    );
  }

  const merchant = profileQuery.data;
  // RN-14: la Puntuación es visible desde 3 reseñas; antes figura como "Nuevo".
  const hasScore = !merchant.isNew && merchant.averageScore !== null;
  const phoneHref = merchant.phone ? buildPhoneHref(merchant.phone) : null;
  const whatsappHref = merchant.whatsapp ? buildWhatsappHref(merchant.whatsapp) : null;
  const socialEntries = Object.entries(merchant.socialLinks);
  const hasContacts = Boolean(phoneHref || whatsappHref || socialEntries.length > 0);

  return (
    <article className="flex flex-col gap-6">
      <div>
        <Link
          href={routes.home}
          className="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-blue underline underline-offset-4"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a comercios
        </Link>
      </div>

      <Card className="overflow-hidden p-0">
        {merchant.coverUrl && (
          <div className="relative aspect-16/9 w-full overflow-hidden border-b-2 border-ink bg-sunken">
            <img
              src={merchant.coverUrl}
              alt=""
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="size-full object-cover"
            />
          </div>
        )}

        <div className="flex flex-col gap-4 p-4 sm:p-6">
          <div className="flex items-start gap-3">
            {merchant.logoUrl ? (
              <img
                src={merchant.logoUrl}
                alt=""
                loading="eager"
                decoding="async"
                className="size-14 shrink-0 rounded-md border-2 border-ink bg-sunken object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex size-14 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-sunken font-display text-2xl font-extrabold text-ink-muted"
              >
                {merchant.name.slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                  {merchant.name}
                </h1>
                <div className="flex shrink-0 items-center gap-3">
                  <span
                    aria-label={formatPriceRangeLabel(merchant.priceRange)}
                    className="font-mono text-base font-bold text-ink"
                  >
                    {formatPriceRange(merchant.priceRange)}
                  </span>
                  <FavoriteButton merchant={merchant} />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default">{MERCHANT_TYPE_LABELS[merchant.typeSlug]}</Badge>
                <Badge variant={merchant.openNow ? 'open' : 'closed'}>
                  {merchant.openNow ? 'Abierto ahora' : 'Cerrado'}
                </Badge>
                {hasScore && merchant.averageScore !== null ? (
                  <span className="inline-flex items-center gap-1 font-sans text-sm font-semibold text-ink">
                    <Star aria-hidden="true" className="size-4 fill-mustard text-ink" />
                    <span>{formatScore(merchant.averageScore)}</span>
                    <span className="font-normal text-ink-muted">({merchant.reviewCount})</span>
                  </span>
                ) : (
                  <Badge variant="tag">Nuevo</Badge>
                )}
              </div>
            </div>
          </div>

          <FavoritesReadError />

          {merchant.description && <p className="text-base text-ink">{merchant.description}</p>}

          <p className="flex items-center gap-1.5 text-sm text-ink-muted">
            <MapPin aria-hidden="true" className="size-4 shrink-0" />
            <span>{merchant.address}</span>
          </p>

          {hasContacts && (
            <div className="flex flex-wrap gap-2 pt-1">
              {phoneHref && merchant.phone && (
                <Button asChild variant="secondary">
                  <a href={phoneHref}>
                    <Phone aria-hidden="true" />
                    {merchant.phone}
                  </a>
                </Button>
              )}
              {whatsappHref && (
                <Button asChild variant="secondary">
                  <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                    <MessageCircle aria-hidden="true" />
                    WhatsApp
                  </a>
                </Button>
              )}
              {socialEntries.map(([network, url]) => (
                <Button key={network} asChild variant="secondary">
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink aria-hidden="true" />
                    {network}
                  </a>
                </Button>
              ))}
            </div>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <MerchantHoursList openingHours={merchant.openingHours} />

        <div className="flex flex-col gap-4">
          <Card asChild>
            <section aria-labelledby="merchant-services-heading" className="gap-3">
              <h2
                id="merchant-services-heading"
                className="flex items-center gap-2 font-display text-lg font-bold"
              >
                <Sparkles aria-hidden="true" className="size-5 shrink-0" />
                Servicios
              </h2>
              {merchant.services.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {merchant.services.map((service) => (
                    <li key={service}>
                      <Badge variant="tag">{MERCHANT_SERVICE_LABELS[service]}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-muted">Sin servicios informados.</p>
              )}
            </section>
          </Card>

          <Card asChild>
            <section aria-labelledby="merchant-payments-heading" className="gap-3">
              <h2
                id="merchant-payments-heading"
                className="flex items-center gap-2 font-display text-lg font-bold"
              >
                <CreditCard aria-hidden="true" className="size-5 shrink-0" />
                Medios de pago
              </h2>
              {merchant.paymentMethods.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {merchant.paymentMethods.map((method) => (
                    <li key={method}>
                      <Badge variant="default">{MERCHANT_PAYMENT_METHOD_LABELS[method]}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-muted">Sin medios de pago informados.</p>
              )}
            </section>
          </Card>
        </div>
      </div>

      {menuQuery.isPending ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-3">
          <span className="sr-only">Cargando menú…</span>
          <Card className="gap-4">
            <Skeleton className="h-6 w-28" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          </Card>
        </div>
      ) : menuQuery.isError ? (
        <Card role="alert" className="items-start gap-3">
          <p className="font-display text-lg font-bold">No pudimos cargar el menú</p>
          <p className="text-sm text-ink-muted">
            {menuQuery.error instanceof ApiError
              ? menuQuery.error.message
              : errorMessage('internal_error', 500)}
          </p>
          <Button variant="secondary" onClick={() => void menuQuery.refetch()}>
            Reintentar
          </Button>
        </Card>
      ) : (
        <MerchantMenuSection menu={menuQuery.data} />
      )}

      <MerchantReviewsSection
        averageScore={merchant.averageScore}
        reviewCount={merchant.reviewCount}
        isNew={merchant.isNew}
        reviewsQuery={reviewsQuery}
      />
    </article>
  );
}
