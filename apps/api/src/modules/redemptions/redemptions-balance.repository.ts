import { and, gt, isNull } from 'drizzle-orm';
import { stamps } from '../../db/schema/index.ts';

// RN-06 y RN-25: la validez se decide con el mismo instante para todos los sellos.
export function availableStampAt(now: Date) {
  return and(isNull(stamps.redemptionId), isNull(stamps.voidedAt), gt(stamps.expiresAt, now));
}
