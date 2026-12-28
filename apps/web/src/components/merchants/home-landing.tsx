'use client';

import { DiscoveryHubSection } from '@/components/home/discovery-hub-section';
import {
  RolesComparisonSection,
  StampsAndRedemptionsSection,
} from '@/components/home/features-and-roles-section';
import { AuthenticatedWelcomeStrip, HomeHeroStage } from '@/components/home/home-hero-stage';
import { MerchantCtaBand } from '@/components/home/merchant-cta-band';
import { StampAndPodiumBand } from '@/components/home/stamp-and-podium-band';
import { KineticMarquee } from '@/components/motion/kinetic-marquee';
import { TicketDivider } from '@/components/motion/ticket-divider';
import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { isDemoModeEnabled } from '@/lib/demo-mode';
import { DEFAULT_MERCHANT_CATEGORIES } from '@/lib/merchant-labels';
import { useMerchantCategoryLeaders } from '@/lib/merchants/use-merchant-category-leaders';
import { navigationAudiencesFor } from '@/lib/navigation/destinations';

/**
 * Inicio público con progresión narrativa al hacer scroll:
 * 1) Hero dual con ganadores abiertos por tipo de comercio (portada real o banner propio).
 * 2) Cinta horizontal de tipos de comercio reales desde la BD.
 * 3) Centro de descubrimiento unificado (Comercios Lista/Mapa ↔ Platos) con filtros estandarizados.
 * 4) Cómo funcionan los sellos y canjes + diferenciales (sin cards).
 * 5) Simulador interactivo de cartón + podio Top 3 real con sellos canjeados y reseñas positivas.
 * 6) Dos roles, una misma mesa (Cliente vs Dueño).
 * 7) Banda arquitectónica «¿Tenés un comercio gastronómico?».
 */
export function HomeLanding() {
  const { status } = useSession();
  const user = useCurrentUser();
  const demoEnabled = isDemoModeEnabled();

  const categoryLeadersQuery = useMerchantCategoryLeaders();
  const categories =
    categoryLeadersQuery.data && categoryLeadersQuery.data.categories.length > 0
      ? categoryLeadersQuery.data.categories
      : DEFAULT_MERCHANT_CATEGORIES;
  const categoryMarqueeItems = categories.map((category) => category.name);
  const stampsPodium = categoryLeadersQuery.data?.stampsPodium ?? [];

  if (status !== 'visitor') {
    const audiences = navigationAudiencesFor(status, user.data?.role);
    return (
      <div className="flex w-full flex-col">
        <AuthenticatedWelcomeStrip userName={user.data?.name} audiences={audiences} />
        <DiscoveryHubSection />
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col">
      <HomeHeroStage demoEnabled={demoEnabled} />

      <KineticMarquee items={categoryMarqueeItems} tone="ink" />

      <DiscoveryHubSection />

      <TicketDivider variant="checker-orange" />

      <StampsAndRedemptionsSection />

      <StampAndPodiumBand
        topMerchants={stampsPodium}
        isLoadingMerchants={categoryLeadersQuery.isPending}
        isError={categoryLeadersQuery.isError}
        onRetry={() => void categoryLeadersQuery.refetch()}
      />

      <RolesComparisonSection />

      <TicketDivider variant="checker" />

      <MerchantCtaBand />
    </div>
  );
}
