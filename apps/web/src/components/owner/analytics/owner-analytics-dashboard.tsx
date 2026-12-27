'use client';

import type { MerchantMembership } from '@cartio/shared';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { FormAlert } from '@/components/auth/form-alert';
import { Button } from '@/components/ui/button';
import {
  SegmentedTabs,
  SegmentedTabsContent,
  SegmentedTabsList,
  SegmentedTabsTrigger,
} from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { OwnerRecentVisits } from '@/components/owner/owner-recent-visits';
import { merchantMembershipsKey } from '@/lib/cashier/use-merchant-memberships';
import { accessDenied } from '@/lib/owner/access-denied';
import { printAnalyticsReport, type FullAnalyticsReport } from '@/lib/owner/analytics-export';
import {
  ANALYTICS_TAB_LABELS,
  ANALYTICS_TABS,
  parseAnalyticsFilters,
  serializeAnalyticsFilters,
  type AnalyticsFilterState,
  type AnalyticsTab,
} from '@/lib/owner/analytics-filters';
import {
  useMerchantAnalyticsCustomers,
  useMerchantAnalyticsDiagnosis,
  useMerchantAnalyticsLoyalty,
  useMerchantAnalyticsOperations,
  useMerchantAnalyticsOverview,
} from '@/lib/owner/use-merchant-analytics';
import { AnalyticsCustomersTab } from './analytics-customers-tab';
import { AnalyticsDiagnosisTab } from './analytics-diagnosis-tab';
import { AnalyticsExportMenu } from './analytics-export-menu';
import { AnalyticsFilterBar } from './analytics-filter-bar';
import { AnalyticsLoyaltyTab } from './analytics-loyalty-tab';
import { AnalyticsOperationsTab } from './analytics-operations-tab';
import { AnalyticsOverviewTab } from './analytics-overview-tab';
import { AnalyticsPrintReport } from './analytics-print-report';

const dayFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' });

function TabLoadingState({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <p role="status" className="sr-only">
        {label}
      </p>
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-56 w-full" />
    </div>
  );
}

function TabErrorState({ error, onRetry }: { error: Error | null; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <FormAlert error={error} />
      <Button variant="secondary" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}

export function OwnerAnalyticsDashboard({ merchantId }: { merchantId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [printReport, setPrintReport] = useState<FullAnalyticsReport | null>(null);

  const cachedMemberships = queryClient.getQueryData<{ items: MerchantMembership[] }>(
    merchantMembershipsKey,
  );
  const merchantName =
    cachedMemberships?.items.find((item) => item.merchantId === merchantId.toLowerCase())?.name ??
    'Comercio';

  useEffect(() => {
    if (!printReport) return;
    let frame1 = 0;
    let frame2 = 0;
    const handleAfterPrint = () => setPrintReport(null);
    window.addEventListener('afterprint', handleAfterPrint);
    frame1 = window.requestAnimationFrame(() => {
      frame2 = window.requestAnimationFrame(() => {
        printAnalyticsReport();
      });
    });
    return () => {
      window.cancelAnimationFrame(frame1);
      window.cancelAnimationFrame(frame2);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, [printReport]);

  const { tab, filters } = parseAnalyticsFilters(searchParams);

  function updateState(nextTab: AnalyticsTab, nextFilters: AnalyticsFilterState) {
    const params = serializeAnalyticsFilters({ tab: nextTab, filters: nextFilters });
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const overview = useMerchantAnalyticsOverview(merchantId, filters, tab === 'overview');
  const operations = useMerchantAnalyticsOperations(merchantId, filters, tab === 'operations');
  const customers = useMerchantAnalyticsCustomers(merchantId, filters, tab === 'customers');
  const loyalty = useMerchantAnalyticsLoyalty(merchantId, filters, tab === 'loyalty');
  const diagnosis = useMerchantAnalyticsDiagnosis(merchantId, filters, tab === 'diagnosis');

  const activeQuery =
    tab === 'overview'
      ? overview
      : tab === 'operations'
        ? operations
        : tab === 'customers'
          ? customers
          : tab === 'loyalty'
            ? loyalty
            : tab === 'diagnosis'
              ? diagnosis
              : null;

  const activeMeta =
    activeQuery && !accessDenied(activeQuery.error) ? activeQuery.data?.meta : undefined;

  return (
    <>
      <section
        aria-labelledby="analytics-dashboard-heading"
        className={printReport ? 'no-print flex flex-col gap-4' : 'flex flex-col gap-4'}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="analytics-dashboard-heading" className="font-display text-xl font-bold">
              Estadísticas y OKRs del negocio
            </h2>
            <p className="text-sm text-ink-muted">
              Datos en vivo en hora de Argentina. Las visitas anuladas quedan fuera de los totales.
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <AnalyticsExportMenu
              merchantId={merchantId}
              filters={filters}
              activeTab={tab}
              onPreparePrintReport={setPrintReport}
            />
            {activeQuery && (
              <Button
                variant="secondary"
                onClick={() => void activeQuery.refetch()}
                loading={activeQuery.isFetching}
              >
                <RefreshCw aria-hidden="true" />
                Actualizar
              </Button>
            )}
          </div>
        </div>

        {tab !== 'visits' && (
          <div className="no-print">
            <AnalyticsFilterBar
              merchantId={merchantId}
              filters={filters}
              onChange={(nextFilters) => updateState(tab, nextFilters)}
            />
          </div>
        )}

        {activeMeta && (
          <p className="text-xs text-ink-muted">
            Período:{' '}
            <strong className="text-ink">
              {dayFormat.format(new Date(activeMeta.period.from))} al{' '}
              {dayFormat.format(new Date(activeMeta.period.to))}
            </strong>{' '}
            ({activeMeta.period.days} días) · Zona horaria {activeMeta.timeZone}
          </p>
        )}

        <SegmentedTabs
          value={tab}
          onValueChange={(value) => updateState(value as AnalyticsTab, filters)}
        >
          <div className="no-print overflow-x-auto pb-1">
            <SegmentedTabsList className="min-w-max">
              {ANALYTICS_TABS.map((tabKey) => (
                <SegmentedTabsTrigger key={tabKey} value={tabKey}>
                  {ANALYTICS_TAB_LABELS[tabKey]}
                </SegmentedTabsTrigger>
              ))}
            </SegmentedTabsList>
          </div>

          <SegmentedTabsContent value="overview">
            {overview.isPending && <TabLoadingState label="Cargando resumen y OKRs…" />}
            {overview.isError && (
              <TabErrorState error={overview.error} onRetry={() => void overview.refetch()} />
            )}
            {overview.data && !accessDenied(overview.error) && (
              <AnalyticsOverviewTab merchantId={merchantId} data={overview.data} />
            )}
          </SegmentedTabsContent>

          <SegmentedTabsContent value="operations">
            {operations.isPending && <TabLoadingState label="Cargando horarios y operación…" />}
            {operations.isError && (
              <TabErrorState error={operations.error} onRetry={() => void operations.refetch()} />
            )}
            {operations.data && !accessDenied(operations.error) && (
              <AnalyticsOperationsTab data={operations.data} />
            )}
          </SegmentedTabsContent>

          <SegmentedTabsContent value="customers">
            {customers.isPending && <TabLoadingState label="Cargando retención y clientes…" />}
            {customers.isError && (
              <TabErrorState error={customers.error} onRetry={() => void customers.refetch()} />
            )}
            {customers.data && !accessDenied(customers.error) && (
              <AnalyticsCustomersTab data={customers.data} />
            )}
          </SegmentedTabsContent>

          <SegmentedTabsContent value="loyalty">
            {loyalty.isPending && <TabLoadingState label="Cargando programa de fidelización…" />}
            {loyalty.isError && (
              <TabErrorState error={loyalty.error} onRetry={() => void loyalty.refetch()} />
            )}
            {loyalty.data && !accessDenied(loyalty.error) && (
              <AnalyticsLoyaltyTab data={loyalty.data} />
            )}
          </SegmentedTabsContent>

          <SegmentedTabsContent value="diagnosis">
            {diagnosis.isPending && <TabLoadingState label="Cargando diagnóstico del menú…" />}
            {diagnosis.isError && (
              <TabErrorState error={diagnosis.error} onRetry={() => void diagnosis.refetch()} />
            )}
            {diagnosis.data && !accessDenied(diagnosis.error) && (
              <AnalyticsDiagnosisTab data={diagnosis.data} />
            )}
          </SegmentedTabsContent>

          <SegmentedTabsContent value="visits">
            <OwnerRecentVisits merchantId={merchantId} />
          </SegmentedTabsContent>
        </SegmentedTabs>
      </section>

      {printReport && (
        <AnalyticsPrintReport
          merchantId={merchantId}
          merchantName={merchantName}
          filters={filters}
          report={printReport}
        />
      )}
    </>
  );
}
