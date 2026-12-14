'use client';

import { Clock } from 'lucide-react';

import {
  formatRedemptionCode,
  formatRemainingTime,
  redemptionCodeAriaLabel,
} from '@/lib/redemptions/format-redemption';

export type RedemptionCodeBoxProps = {
  code: string;
  secondsLeft: number;
};

/**
 * Caja del código de canje de 6 dígitos y su cuenta regresiva (docs/screens.md › Código de canje).
 * Usa `stroke-thick` (`border-3`), `shadow-lg`, `mono` de 40 px en dos grupos de 3 y lectura dígito
 * por dígito para lectores de pantalla.
 */
export function RedemptionCodeBox({ code, secondsLeft }: RedemptionCodeBoxProps) {
  return (
    <div className="flex w-full flex-col items-center gap-4 rounded-lg border-3 border-ink bg-paper px-6 py-7 text-center shadow-lg">
      <p
        aria-label={redemptionCodeAriaLabel(code)}
        className="font-mono text-[2.5rem] leading-none font-bold tracking-widest text-ink tabular-nums"
      >
        {formatRedemptionCode(code)}
      </p>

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
    </div>
  );
}
