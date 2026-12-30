'use client';

import {
  BadgePlus,
  Clock,
  CreditCard,
  ExternalLink,
  Lock,
  MapPin,
  MessageCircle,
  MessageSquareText,
  Navigation,
  Phone,
  Sparkles,
  Star,
  Tag,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useSyncExternalStore, type ReactNode } from 'react';

import { FavoriteButton } from '@/components/favorites/favorite-button';
import { FavoritesReadError } from '@/components/favorites/favorites-read-error';
import { ParallaxFrame } from '@/components/motion/parallax-frame';
import { MerchantLogo, merchantInitials } from '@/components/merchants/merchant-logo';
import { BackLink } from '@/components/navigation/screen-header';
import {
  WorkspaceSidebar,
  type WorkspaceSidebarGroup,
} from '@/components/navigation/workspace-sidebar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  SegmentedTabs,
  SegmentedTabsContent,
  SegmentedTabsList,
  SegmentedTabsTrigger,
} from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import {
  MERCHANT_PAYMENT_METHOD_LABELS,
  MERCHANT_SERVICE_LABELS,
  MERCHANT_TYPE_ICONS,
  MERCHANT_TYPE_LABELS,
  buildDirectionsHref,
  buildPhoneHref,
  buildWhatsappHref,
  formatPriceRangeLabel,
  formatPriceRangeText,
  formatScore,
  formatTodayHours,
} from '@/lib/merchant-profile/format';
import { useMerchantMenu, useMerchantProfile } from '@/lib/merchant-profile/use-merchant-profile';
import { useMerchantReviews } from '@/lib/merchant-profile/use-merchant-reviews';
import { routes } from '@/lib/routes';

import { MerchantHoursList } from './merchant-hours-list';
import {
  MerchantMenuSection,
  filterMenuCategories,
  getVisibleMenuCategories,
  type MenuTag,
} from './merchant-menu-section';
import { MerchantProfileSkeleton } from './merchant-profile-skeleton';
import { MerchantReviewsSection } from './merchant-reviews-section';

export type MerchantProfileScreenProps = {
  slug: string;
};

type ProfileTab = 'menu' | 'resenas';

// El `lg` de Tailwind (64rem): desde acá el sidebar es sticky y colapsable.
const WIDE_QUERY = '(min-width: 64rem)';

const compactSidebarActionClass =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-2 border-line-muted bg-cream text-ink transition-colors hover:border-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';

/** Si la pantalla cumple `query`. En el servidor y en navegadores sin `matchMedia`, `false`. */
function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    () => false,
  );
}

/** Un dato de la ficha en su línea, con su ícono (docs/screens.md › HU-04). */
function InfoLine({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-sm text-ink [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-ink-muted">
      {icon}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/**
 * Ficha pública del comercio (#419): `WorkspaceSidebar` modular colapsable a la izquierda (secciones,
 * categorías del menú, datos generales, horarios RN-41 y acciones) y portada + encabezado + menú/reseñas
 * a la derecha.
 */
export function MerchantProfileScreen({ slug }: MerchantProfileScreenProps) {
  const profileQuery = useMerchantProfile(slug);
  const menuQuery = useMerchantMenu(slug);
  const reviewsQuery = useMerchantReviews(slug);
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab: ProfileTab = searchParams.get('tab') === 'resenas' ? 'resenas' : 'menu';
  const [now] = useState(() => new Date());
  const isWide = useMediaQuery(WIDE_QUERY);
  const [menuSearch, setMenuSearch] = useState('');
  const [onlyTopRated, setOnlyTopRated] = useState(false);
  const [selectedTags, setSelectedTags] = useState<MenuTag[]>([]);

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
      <div className="mx-auto flex w-full max-w-120 flex-col items-start gap-3 px-4 py-10">
        <h1 className="font-display text-2xl font-extrabold">No encontramos este comercio</h1>
        <p className="text-sm text-ink-muted">
          Puede que el enlace esté mal o que este comercio ya no esté publicado en Cartio.
        </p>
        <Button asChild variant="secondary">
          <Link href={routes.home}>Volver al inicio</Link>
        </Button>
      </div>
    );
  }

  if (profileQuery.isError) {
    return (
      <Card role="alert" className="mx-auto my-10 w-full max-w-120 items-start gap-3">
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
  const TypeIcon = MERCHANT_TYPE_ICONS[merchant.typeSlug];
  const directionsHref = buildDirectionsHref(merchant.location);
  const phoneHref = merchant.phone ? buildPhoneHref(merchant.phone) : null;
  const whatsappHref = merchant.whatsapp ? buildWhatsappHref(merchant.whatsapp) : null;
  const socialEntries = Object.entries(merchant.socialLinks);

  const menuCategories = menuQuery.data ? getVisibleMenuCategories(menuQuery.data) : [];
  const visibleMenuCategories = filterMenuCategories(menuCategories, {
    search: menuSearch,
    onlyTopRated,
    selectedTags,
  });
  const totalMenuItems = menuCategories.reduce((sum, category) => sum + category.items.length, 0);

  const toggleMenuTag = (tag: MenuTag) => {
    setSelectedTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
    );
  };

  const clearMenuFilters = () => {
    setMenuSearch('');
    setOnlyTopRated(false);
    setSelectedTags([]);
  };

  const changeTab = (value: string) => {
    router.replace(value === 'resenas' ? '?tab=resenas' : window.location.pathname, {
      scroll: false,
    });
  };

  const sidebarGroups: WorkspaceSidebarGroup[] = [
    {
      id: 'sections',
      ariaLabel: 'Secciones de la ficha',
      title: 'Secciones',
      items: [
        {
          id: 'menu',
          label: 'Menú',
          icon: UtensilsCrossed,
          current: tab === 'menu',
          badge: menuQuery.data ? totalMenuItems : undefined,
          onClick: () => changeTab('menu'),
        },
        {
          id: 'reviews',
          label: 'Reseñas',
          icon: MessageSquareText,
          current: tab === 'resenas',
          badge: merchant.reviewCount,
          onClick: () => changeTab('resenas'),
        },
      ],
    },
  ];

  if (isWide && tab === 'menu' && visibleMenuCategories.length > 0) {
    sidebarGroups.push({
      id: 'categories',
      ariaLabel: 'Categorías del menú',
      title: 'Categorías',
      items: visibleMenuCategories.map((category) => ({
        id: category.id,
        label: category.name,
        icon: Tag,
        href: `#categoria-${category.id}`,
        badge: category.items.length,
      })),
    });
  }

  return (
    <article className="flex flex-1 flex-col bg-cream lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col px-4 py-6 lg:px-8 lg:py-8">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
          <div className="flex items-center justify-between gap-3">
            <BackLink href={routes.home} />
            <FavoriteButton merchant={merchant} appearance="labeled" />
          </div>

          {/* Portada editorial con paralaje suave o banner tipográfico con iniciales. */}
          <ParallaxFrame
            strength={8}
            className="h-44 w-full rounded-lg border-2 border-ink bg-orange shadow-lg lg:h-64"
          >
            {merchant.coverUrl ? (
              <img
                src={merchant.coverUrl}
                alt=""
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="size-full object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex size-full items-center justify-center bg-ink font-display text-6xl font-extrabold tracking-tight text-orange lg:text-8xl"
              >
                {merchantInitials(merchant.name)}
              </div>
            )}
          </ParallaxFrame>

          <div className="flex flex-col gap-2 rounded-lg border-2 border-ink bg-paper p-4 shadow-md sm:p-5">
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-balance lg:text-4xl">
              {merchant.name}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={merchant.openNow ? 'open' : 'closed'}>
                {merchant.openNow ? 'Abierto ahora' : 'Cerrado'}
              </Badge>
              <Badge variant="default">
                <TypeIcon aria-hidden="true" />
                {MERCHANT_TYPE_LABELS[merchant.typeSlug]}
              </Badge>
              <Badge variant="default">
                <span aria-hidden="true">{formatPriceRangeText(merchant.priceRange)}</span>
                <span className="sr-only">{formatPriceRangeLabel(merchant.priceRange)}</span>
              </Badge>
              {hasScore && merchant.averageScore !== null ? (
                <span className="inline-flex items-center gap-1 rounded-sm border-2 border-ink bg-paper px-2 py-0.5 font-mono text-sm font-bold text-ink">
                  <Star aria-hidden="true" className="size-4 fill-mustard text-ink" />
                  <span>
                    <span className="sr-only">Puntuación </span>
                    {formatScore(merchant.averageScore)}
                  </span>
                  <span className="font-sans font-normal text-ink-muted">
                    ({merchant.reviewCount} {merchant.reviewCount === 1 ? 'reseña' : 'reseñas'})
                  </span>
                </span>
              ) : (
                <Badge variant="tag">
                  <BadgePlus aria-hidden="true" />
                  Nuevo
                </Badge>
              )}
            </div>
          </div>

          <FavoritesReadError />

          <SegmentedTabs
            value={tab}
            onValueChange={changeTab}
            className="flex min-w-0 flex-col gap-5"
          >
            <SegmentedTabsList aria-label="Secciones del comercio">
              <SegmentedTabsTrigger value="menu">Menú</SegmentedTabsTrigger>
              <SegmentedTabsTrigger value="resenas">
                Reseñas ({merchant.reviewCount})
              </SegmentedTabsTrigger>
            </SegmentedTabsList>

            <SegmentedTabsContent value="menu">
              {menuQuery.isPending ? (
                <div role="status" aria-busy="true" className="flex flex-col gap-3">
                  <span className="sr-only">Cargando menú…</span>
                  <Skeleton className="h-28 w-full" />
                  <Skeleton className="h-28 w-full" />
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
                <MerchantMenuSection
                  menu={menuQuery.data}
                  showCategoriesNav={!isWide}
                  filters={{
                    search: menuSearch,
                    onSearchChange: setMenuSearch,
                    onlyTopRated,
                    onToggleTopRated: () => setOnlyTopRated((prev) => !prev),
                    selectedTags,
                    onToggleTag: toggleMenuTag,
                    onClear: clearMenuFilters,
                  }}
                />
              )}
            </SegmentedTabsContent>

            <SegmentedTabsContent value="resenas">
              <MerchantReviewsSection
                averageScore={merchant.averageScore}
                reviewCount={merchant.reviewCount}
                isNew={merchant.isNew}
                reviewsQuery={reviewsQuery}
              />
            </SegmentedTabsContent>
          </SegmentedTabs>
        </div>
      </div>

      <WorkspaceSidebar
        ariaLabel="Datos del comercio"
        width="lg"
        mobileFlow="stacked"
        collapsible={isWide}
        className="lg:order-first"
        header={
          <div className="flex items-center gap-3 rounded-md border-2 border-ink bg-cream p-3 shadow-sm">
            <MerchantLogo merchant={merchant} priority className="size-12 shrink-0" />
            <p className="min-w-0 flex-1 font-display text-base leading-snug font-extrabold wrap-break-word text-ink">
              {merchant.name}
            </p>
          </div>
        }
        collapsedHeader={<MerchantLogo merchant={merchant} priority className="size-10" />}
        groups={sidebarGroups}
        body={
          <div className="flex flex-col gap-3">
            {merchant.description && <p className="text-sm text-ink">{merchant.description}</p>}

            <div className="flex flex-col gap-2.5">
              <InfoLine icon={<MapPin aria-hidden="true" />}>{merchant.address}</InfoLine>
              <InfoLine icon={<Clock aria-hidden="true" />}>
                {/* RN-41: abierto ahora y el horario de hoy, con la semana entera en el desplegable. */}
                <p>
                  <span className="inline-flex items-center gap-1.5">
                    {merchant.openNow ? (
                      <span
                        aria-hidden="true"
                        className="inline-block size-2 rounded-full bg-success"
                      />
                    ) : (
                      <Lock aria-hidden="true" className="size-3.5 text-ink-muted" />
                    )}
                    <strong className="font-semibold">
                      {merchant.openNow ? 'Abierto' : 'Cerrado'}
                    </strong>
                  </span>
                  {merchant.openingHours.length > 0 && (
                    <span> · {formatTodayHours(merchant.openingHours, now)}</span>
                  )}
                </p>
                {merchant.openingHours.length > 0 ? (
                  <details className="mt-1" open={isWide || undefined}>
                    <summary className="min-h-11 py-2 font-semibold text-blue underline underline-offset-4 lg:hidden">
                      Ver todos los horarios
                    </summary>
                    <MerchantHoursList openingHours={merchant.openingHours} />
                  </details>
                ) : (
                  <p className="text-ink-muted">Este comercio todavía no cargó sus horarios.</p>
                )}
              </InfoLine>
              {merchant.services.length > 0 && (
                <InfoLine icon={<Sparkles aria-hidden="true" />}>
                  <span className="sr-only">Servicios: </span>
                  {merchant.services.map((service) => MERCHANT_SERVICE_LABELS[service]).join(' · ')}
                </InfoLine>
              )}
              {merchant.paymentMethods.length > 0 && (
                <InfoLine icon={<CreditCard aria-hidden="true" />}>
                  <span className="sr-only">Medios de pago: </span>
                  {merchant.paymentMethods
                    .map((method) => MERCHANT_PAYMENT_METHOD_LABELS[method])
                    .join(' · ')}
                </InfoLine>
              )}
            </div>
          </div>
        }
        footer={
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
              <Button asChild variant="blue">
                <a href={directionsHref} target="_blank" rel="noopener noreferrer">
                  <Navigation aria-hidden="true" />
                  Cómo llegar
                </a>
              </Button>
              {phoneHref && (
                <Button asChild variant="secondary">
                  <a href={phoneHref} aria-label={`Llamar al ${merchant.phone}`}>
                    <Phone aria-hidden="true" />
                    Llamar
                  </a>
                </Button>
              )}
            </div>
            {(whatsappHref || socialEntries.length > 0) && (
              <ul className="flex flex-wrap gap-x-4 gap-y-1">
                {whatsappHref && (
                  <li>
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-blue underline underline-offset-4"
                    >
                      <MessageCircle aria-hidden="true" className="size-4" />
                      WhatsApp
                    </a>
                  </li>
                )}
                {socialEntries.map(([network, url]) => (
                  <li key={network}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-blue underline underline-offset-4"
                    >
                      <ExternalLink aria-hidden="true" className="size-4" />
                      {network}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        }
        collapsedFooter={
          <>
            <a
              href={directionsHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Cómo llegar"
              title="Cómo llegar"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-2 border-ink bg-blue text-paper transition-colors hover:bg-blue/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
            >
              <Navigation aria-hidden="true" className="size-5" />
            </a>
            {phoneHref && (
              <a
                href={phoneHref}
                aria-label={`Llamar al ${merchant.phone}`}
                title="Llamar"
                className={compactSidebarActionClass}
              >
                <Phone aria-hidden="true" className="size-5" />
              </a>
            )}
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp"
                title="WhatsApp"
                className={compactSidebarActionClass}
              >
                <MessageCircle aria-hidden="true" className="size-5" />
              </a>
            )}
          </>
        }
      />
    </article>
  );
}
