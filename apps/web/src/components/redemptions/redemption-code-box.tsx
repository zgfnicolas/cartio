'use client';

import { Clock, Gift } from 'lucide-react';

import { TicketDivider } from '@/components/motion/ticket-divider';
import {
  formatRedemptionCode,
  formatRemainingTime,
  redemptionCodeAriaLabel,
} from '@/lib/redemptions/format-redemption';

const REDEMPTION_TOTAL_SECONDS = 15 * 60;

export type RedemptionCodeBoxProps = {
  code: string;
  secondsLeft: number;
};

/**
 * Código de canje troquelado de 6 dígitos y su cuenta regresiva (docs/screens.md ›
 * Código de canje). Usa `stroke-thick` (`border-3`), `shadow-lg`, `mono` de 40 px y lectura dígito
 * por dígito para lectores de pantalla.
 */
export function RedemptionCodeBox({ code, secondsLeft }: RedemptionCodeBoxProps) {
  const progressPercent = Math.max(
    0,
    Math.min(100, Math.round((secondsLeft / REDEMPTION_TOTAL_SECONDS) * 100)),
  );

  return (
    <div className="overflow-hidden rounded-lg border-3 border-ink bg-paper text-center shadow-lg">
      <div className="flex items-center justify-center gap-2 border-b-2 border-ink bg-lime px-4 py-2 text-ink">
        <Gift aria-hidden="true" className="size-4 shrink-0" />
        <span className="font-mono text-xs font-bold tracking-wide uppercase">
          Código de canje · 1 solo uso
        </span>
      </div>

      <div className="px-6 py-7">
        <p
          aria-label={redemptionCodeAriaLabel(code)}
          className="font-mono text-[2.5rem] leading-none font-bold tracking-widest text-ink tabular-nums"
        >
          {formatRedemptionCode(code)}
        </p>
      </div>

      <TicketDivider variant="ticket" />

      <div className="flex flex-col gap-2.5 bg-sunken px-6 py-4">
        <div className="flex items-center justify-center gap-2 text-sm text-ink-muted">
          <Clock aria-hidden="true" className="size-4 shrink-0 text-ink" />
          {secondsLeft > 0 ? (
            <span>
              Vence en{' '}
              <strong className="font-mono font-bold text-ink tabular-nums">
                {formatRemainingTime(secondsLeft)}
              </strong>
            </span>
          ) : (
            <span>Verificando vencimiento…</span>
          )}
        </div>
        <div
          aria-hidden="true"
          className="h-2 w-full overflow-hidden rounded-full border border-ink bg-paper"
        >
          <div
            className={
              secondsLeft <= 60
                ? 'h-full bg-orange motion-safe:transition-[width] motion-safe:duration-500'
                : 'h-full bg-ink motion-safe:transition-[width] motion-safe:duration-500'
            }
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </div>
  );
}
