'use client';

import type { MerchantAnalyticsLoyaltyResponse } from '@cartio/shared';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { FunnelChart, HorizontalBarChart } from './analytics-charts';

const intFmt = new Intl.NumberFormat('es-AR');
const decFmt = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const arsFmt = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
});

export function AnalyticsLoyaltyTab({ data }: { data: MerchantAnalyticsLoyaltyResponse }) {
  const { program, stamps, redemptionFunnel, rewardsRanking } = data;

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Vencimiento configurado</dt>
          <dd className="font-mono text-2xl font-bold">{program.expirationDays} días</dd>
        </Card>
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Saldo activo circulando</dt>
          <dd className="font-mono text-2xl font-bold">{intFmt.format(stamps.activeBalance)}</dd>
          <dd className="text-xs text-ink-muted">sellos vigentes hoy</dd>
        </Card>
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Por vencer en 30 días</dt>
          <dd className="font-mono text-2xl font-bold">{intFmt.format(stamps.expiringIn30d)}</dd>
          <dd className="text-xs text-ink-muted">oportunidad de reactivación</dd>
        </Card>
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Entrega mediana de canje</dt>
          <dd className="font-mono text-2xl font-bold">
            {redemptionFunnel.medianDeliveryMinutes === null
              ? 'Sin datos'
              : `${decFmt.format(redemptionFunnel.medianDeliveryMinutes)} min`}
          </dd>
          <dd className="text-xs text-ink-muted">desde el pedido hasta el mostrador</dd>
        </Card>
      </dl>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-3">
          <div>
            <h3 className="font-display text-lg font-bold">Flujo de sellos en el período</h3>
            <p className="text-sm text-ink-muted">
              Tasa de canje:{' '}
              {stamps.redemptionRatePct === null
                ? '—'
                : `${decFmt.format(stamps.redemptionRatePct)} %`}{' '}
              · Vencimiento:{' '}
              {stamps.expirationRatePct === null
                ? '—'
                : `${decFmt.format(stamps.expirationRatePct)} %`}
            </p>
          </div>
          <FunnelChart
            steps={[
              {
                key: 'issued',
                label: 'Sellos emitidos',
                count: stamps.issuedInPeriod,
                accent: 'orange',
              },
              {
                key: 'redeemed',
                label: 'Sellos canjeados',
                count: stamps.redeemedInPeriod,
                accent: 'lime',
              },
              {
                key: 'expired',
                label: 'Sellos vencidos',
                count: stamps.expiredInPeriod,
                accent: 'mustard',
              },
              {
                key: 'voided',
                label: 'Sellos anulados',
                count: stamps.voidedInPeriod,
                accent: 'error',
              },
            ]}
          />
        </Card>

        <Card className="gap-3">
          <div>
            <h3 className="font-display text-lg font-bold">Embudo de canjes (RN-07)</h3>
            <p className="text-sm text-ink-muted">
              Efectividad de entrega:{' '}
              {redemptionFunnel.deliveryRatePct === null
                ? '—'
                : `${decFmt.format(redemptionFunnel.deliveryRatePct)} %`}
            </p>
          </div>
          <FunnelChart
            steps={[
              {
                key: 'requested',
                label: 'Canjes solicitados',
                count: redemptionFunnel.requested,
                accent: 'blue',
              },
              {
                key: 'delivered',
                label: 'Entregados en caja',
                count: redemptionFunnel.delivered,
                accent: 'lime',
              },
              {
                key: 'expired',
                label: 'Vencidos (15 min sin retirar)',
                count: redemptionFunnel.expired,
                accent: 'mustard',
              },
              {
                key: 'cancelled',
                label: 'Cancelados',
                count: redemptionFunnel.cancelled,
                accent: 'error',
              },
            ]}
          />
        </Card>
      </div>

      <Card className="gap-3">
        <div>
          <h3 className="font-display text-xl font-bold">Ranking de recompensas entregadas</h3>
          <p className="text-sm text-ink-muted">
            Valor estimado calculado según el precio actual del producto en el menú.
          </p>
        </div>

        {rewardsRanking.length === 0 ? (
          <p className="text-sm text-ink-muted">Todavía no creaste recompensas en este comercio.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <HorizontalBarChart
              accent="lime"
              items={rewardsRanking.map((r) => ({
                key: r.rewardId,
                label: r.rewardName,
                value: r.deliveredCount,
                formattedValue: `${intFmt.format(r.deliveredCount)} canjes`,
                secondary: `${r.stampCost} sellos`,
              }))}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Detalle de recompensas y valor en menú</caption>
                <thead className="bg-sunken">
                  <tr>
                    <th scope="col" className="p-2">
                      Recompensa
                    </th>
                    <th scope="col" className="p-2 text-right">
                      Costo
                    </th>
                    <th scope="col" className="p-2 text-right">
                      Entregas
                    </th>
                    <th scope="col" className="p-2 text-right">
                      Valor menú
                    </th>
                    <th scope="col" className="p-2">
                      Estado
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rewardsRanking.map((r) => (
                    <tr key={r.rewardId} className="border-b border-line-muted">
                      <th scope="row" className="p-2 font-semibold">
                        {r.rewardName}
                        <span className="block text-xs font-normal text-ink-muted">
                          {r.menuItemName}
                        </span>
                      </th>
                      <td className="p-2 text-right font-mono">{r.stampCost}</td>
                      <td className="p-2 text-right font-mono">
                        {intFmt.format(r.deliveredCount)}
                      </td>
                      <td className="p-2 text-right font-mono">
                        {arsFmt.format(r.estimatedMenuValueCents / 100)}
                      </td>
                      <td className="p-2">
                        <Badge variant="tag">{r.active ? 'Activa' : 'Inactiva'}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
