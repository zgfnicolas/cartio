import { createHmac, randomBytes } from 'node:crypto';
import { ipKeyGenerator } from 'express-rate-limit';
import { RateLimitError } from '../../middlewares/problem.ts';

const LOGIN_WINDOW_MS = 15 * 60_000;
const HOUR_WINDOW_MS = 60 * 60_000;
const PHOTO_WINDOW_MS = 24 * 60 * 60_000;
const STAFF_LOOKUP_LIMIT = 20;

type Quota = { key: string; limit: number; windowMs: number };
type Bucket = { hits: number; resetsAt: number };

export function createAccountRateLimits({ now = Date.now }: { now?: () => number } = {}) {
  const buckets = new Map<string, Bucket>();
  const keySecret = randomBytes(32);
  let nextCleanup = 0;

  const emailKey = (email: string) =>
    createHmac('sha256', keySecret).update(email.trim().toLowerCase()).digest('hex');

  function consume(quotas: Quota[]) {
    const time = now();
    if (time >= nextCleanup) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetsAt <= time) buckets.delete(key);
      }
      nextCleanup = time + LOGIN_WINDOW_MS;
    }

    const entries = quotas.map(({ key, limit, windowMs }) => {
      const current = buckets.get(key);
      const bucket =
        current && current.resetsAt > time ? current : { hits: 0, resetsAt: time + windowMs };
      return { key, limit, bucket };
    });
    const blocked = entries.filter(({ bucket, limit }) => bucket.hits >= limit);
    if (blocked.length > 0) {
      const retryAt = Math.max(...blocked.map(({ bucket }) => bucket.resetsAt));
      throw new RateLimitError(Math.ceil((retryAt - time) / 1000));
    }

    // RNF-08: revisar ambos cupos antes de reservar evita cargos parciales.
    for (const { key, bucket } of entries) {
      bucket.hits += 1;
      buckets.set(key, bucket);
    }
    return entries;
  }

  const staffLookupKey = (ownerId: string) => `staff-lookup:owner:${ownerId}`;

  return {
    consumeRegistration(ip: string) {
      consume([
        { key: `registration:ip:${ipKeyGenerator(ip)}`, limit: 5, windowMs: HOUR_WINDOW_MS },
      ]);
    },

    // RNF-08: evita ráfagas automáticas contra el acceso rápido de demo (#290).
    consumeDemoLogin(ip: string) {
      consume([
        { key: `demo-login:ip:${ipKeyGenerator(ip)}`, limit: 20, windowMs: LOGIN_WINDOW_MS },
      ]);
    },

    // RNF-08: acota las solicitudes para sumar un comercio por correo (#291).
    consumeMerchantOnboardingRequest(ip: string) {
      consume([
        { key: `merchant-onboarding:ip:${ipKeyGenerator(ip)}`, limit: 3, windowMs: HOUR_WINDOW_MS },
      ]);
    },

    reserveLogin(ip: string, email: string): () => void {
      const entries = consume([
        { key: `login:ip:${ipKeyGenerator(ip)}`, limit: 5, windowMs: LOGIN_WINDOW_MS },
        { key: `login:email:${emailKey(email)}`, limit: 5, windowMs: LOGIN_WINDOW_MS },
      ]);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        for (const { key, bucket } of entries) {
          if (buckets.get(key) !== bucket) continue;
          bucket.hits -= 1;
          if (bucket.hits === 0) buckets.delete(key);
        }
      };
    },

    consumeResend(ip: string, email: string) {
      consume([
        { key: `resend:ip:${ipKeyGenerator(ip)}`, limit: 10, windowMs: HOUR_WINDOW_MS },
        { key: `resend:email:${emailKey(email)}`, limit: 3, windowMs: HOUR_WINDOW_MS },
      ]);
    },

    // RN-46, RNF-08: 5 intentos de cambiar la contraseña cada 15 minutos por usuario.
    consumePasswordChange(userId: string) {
      consume([{ key: `password-change:user:${userId}`, limit: 5, windowMs: LOGIN_WINDOW_MS }]);
    },

    // RN-22, HU-01, RNF-08: cada registro gasta el cupo de reenvío por email (3 por hora) sin
    // lanzar el 429: la respuesta del registro no puede distinguir cuentas.
    tryConsumeResendEmail(email: string): boolean {
      try {
        consume([{ key: `resend:email:${emailKey(email)}`, limit: 3, windowMs: HOUR_WINDOW_MS }]);
        return true;
      } catch (error) {
        if (error instanceof RateLimitError) return false;
        throw error;
      }
    },

    // RNF-08: 20 fotos por día y por usuario, contadas al firmar la subida.
    consumePhotoUpload(userId: string) {
      consume([{ key: `photo:user:${userId}`, limit: 20, windowMs: PHOTO_WINDOW_MS }]);
    },

    consumeStaffLookup(ownerId: string) {
      consume([
        { key: staffLookupKey(ownerId), limit: STAFF_LOOKUP_LIMIT, windowMs: HOUR_WINDOW_MS },
      ]);
    },

    // Consulta el cupo sin gastar ninguno.
    remainingStaffLookups(ownerId: string) {
      const bucket = buckets.get(staffLookupKey(ownerId));
      return bucket && bucket.resetsAt > now()
        ? STAFF_LOOKUP_LIMIT - bucket.hits
        : STAFF_LOOKUP_LIMIT;
    },

    // RNF-08: cuenta el escaneo aunque la ubicación o el token no sean válidos.
    consumeMerchantQrScan(customerId: string) {
      consume([{ key: `merchant-qr-scan:user:${customerId}`, limit: 10, windowMs: 60_000 }]);
    },

    // RNF-08: 5 pedidos de canje por hora y por cliente.
    consumeRedemptionRequest(customerId: string) {
      consume([
        { key: `redemption-request:user:${customerId}`, limit: 5, windowMs: HOUR_WINDOW_MS },
      ]);
    },

    consumePasswordRecovery(ip: string, email: string) {
      consume([
        { key: `recovery:ip:${ipKeyGenerator(ip)}`, limit: 10, windowMs: HOUR_WINDOW_MS },
        { key: `recovery:email:${emailKey(email)}`, limit: 3, windowMs: HOUR_WINDOW_MS },
      ]);
    },
  };
}

export type AccountRateLimits = ReturnType<typeof createAccountRateLimits>;
