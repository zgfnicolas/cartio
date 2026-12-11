'use client';

import { merchantQrScanRequestSchema, type MerchantQrScanRequest } from '@cartio/shared';

export type PreciseLocation = MerchantQrScanRequest['location'];

export type LocationErrorReason = 'unsupported' | 'denied' | 'unavailable' | 'timeout';

export type PreciseLocationResult =
  { ok: true; location: PreciseLocation } | { ok: false; reason: LocationErrorReason };

const PRECISE_LOCATION_TIMEOUT_MS = 10_000;
const locationSchema = merchantQrScanRequestSchema.shape.location;

/**
 * Pide la ubicación precisa del navegador solo para validar la geocerca de 150 m (RN-04).
 * Nunca se persiste en storage, URL ni logs (RNF-09).
 */
export function requestPreciseLocation(
  geolocation: Geolocation | undefined = typeof navigator !== 'undefined'
    ? navigator.geolocation
    : undefined,
): Promise<PreciseLocationResult> {
  if (!geolocation) {
    return Promise.resolve({ ok: false, reason: 'unsupported' });
  }

  return new Promise<PreciseLocationResult>((resolve) => {
    geolocation.getCurrentPosition(
      (position) => {
        const parsed = locationSchema.safeParse({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
        if (!parsed.success) {
          resolve({ ok: false, reason: 'unavailable' });
          return;
        }
        resolve({ ok: true, location: parsed.data });
      },
      (error) => {
        if (error.code === 1) {
          resolve({ ok: false, reason: 'denied' });
        } else if (error.code === 3) {
          resolve({ ok: false, reason: 'timeout' });
        } else {
          resolve({ ok: false, reason: 'unavailable' });
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: PRECISE_LOCATION_TIMEOUT_MS,
      },
    );
  });
}
