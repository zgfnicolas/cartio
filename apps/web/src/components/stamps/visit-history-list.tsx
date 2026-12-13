'use client';

import { CalendarCheck } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { formatVisitDateTime } from '@/lib/stamps/format-stamp-dates';
import type { CustomerVisitHistoryItem } from '@/lib/stamps/use-visit-history';
import { cn } from '@/lib/utils';

export type VisitHistoryListProps = {
  items: readonly CustomerVisitHistoryItem[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  nextPageError: string | null;
  onLoadMore: () => void;
};

/**
 * Historial paginado de visitas del cliente (docs/screens.md › HU-08).
 * Las visitas anuladas (RN-25) se muestran tachadas y con badge "Anulada".
 */
export function VisitHistoryList({
  items,
  hasNextPage,
  isFetchingNextPage,
  nextPageError,
  onLoadMore,
}: VisitHistoryListProps) {
  if (items.length === 0) {
    return (
      <EmptyState icon={<CalendarCheck />} title="Todavía no tenés visitas">
        Cada visita confirmada en un comercio de Cartio aparece acá con su fecha y hora.
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="gap-0 p-0">
        <ul aria-label="Historial de visitas" className="divide-y divide-line-muted">
          {items.map((visit) => (
            <li
              key={visit.visitId}
              className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    'font-semibold',
                    visit.voided ? 'text-ink-muted line-through' : 'text-ink',
                  )}
                >
                  {visit.merchant.name}
                </p>
                <p className={cn('text-xs text-ink-muted', visit.voided && 'line-through')}>
                  {formatVisitDateTime(visit.createdAt)}
                </p>
              </div>

              {/* RN-25: la visita anulada queda en el historial marcada como tal. */}
              {visit.voided ? (
                <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                  <Badge variant="closed">Anulada</Badge>
                  <span className="text-xs text-ink-muted">Anulada por el comercio</span>
                </div>
              ) : (
                <span className="shrink-0 font-mono text-sm font-bold text-ink">+1 sello</span>
              )}
            </li>
          ))}
        </ul>
      </Card>

      {nextPageError && (
        <Banner tone="error" title="No pudimos cargar más visitas.">
          {nextPageError}
        </Banner>
      )}

      {hasNextPage && (
        <Button
          variant="secondary"
          loading={isFetchingNextPage}
          onClick={onLoadMore}
          className="w-full"
        >
          Cargar más visitas
        </Button>
      )}
    </div>
  );
}
