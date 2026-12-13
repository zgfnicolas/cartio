// Segunda parte del generador del seed (#104): visitas validadas, sus tokens QR, los sellos y los
// canjes. Un sello solo existe porque hay una visita (RN-01, RN-05) y una visita por día de
// negocio, cliente y comercio (RN-02, RN-40).
import { DEMO_MERCHANT_A, DEMO_MERCHANT_B, type MerchantTypeSlug } from './catalog/merchants.ts';
import { DEMO_CUSTOMER, type Activity } from './catalog/people.ts';
import { addMs, DAY, HOUR, MINUTE, type SeedClock } from './clock.ts';
import { seedId } from './ids.ts';
import type { Rng } from './random.ts';
import type {
  MerchantRt,
  PersonRt,
  QrTokenRow,
  RedemptionRow,
  StampRt,
  VisitRt,
} from './seed-types.ts';

/** Café Aurora: a Ana le faltan 9 de 10 sellos para el café de regalo (guion de la demo). */
export const DEMO_REWARD_KEY = 'flat-white';
export const DEMO_REWARD_COST = 10;
/** Sellos que Ana tiene sin canjear en el comercio A: uno menos que el costo. */
export const DEMO_ANA_BALANCE = DEMO_REWARD_COST - 1;
const ANA_VISITS_AT_A = DEMO_REWARD_COST + DEMO_ANA_BALANCE;
const ANA_MAX_VISITS_AT_B = 5; // menos que la recompensa más barata de B (6): no canjea ahí

const VISIT_COUNT: Record<Activity, readonly [number, number]> = {
  heavy: [40, 65],
  regular: [18, 32],
  light: [6, 12],
  none: [0, 0],
};
const FAVORITE_COUNT: Record<Activity, readonly [number, number]> = {
  heavy: [5, 8],
  regular: [3, 5],
  light: [2, 3],
  none: [0, 0],
};

// Franjas horarias (hora local) en que se visita cada tipo de comercio.
const HOUR_WINDOWS: Record<MerchantTypeSlug, readonly (readonly [number, number])[]> = {
  cafe: [
    [8, 12],
    [16, 19],
  ],
  bakery: [
    [7, 11],
    [17, 20],
  ],
  restaurant: [
    [12, 14],
    [20, 23],
  ],
  ice_cream_shop: [[15, 23]],
  fast_food: [
    [12, 14],
    [20, 23],
  ],
};

const VOID_REASONS = [
  'Se cargó por error: la persona no había consumido.',
  'Visita duplicada en la caja.',
  'La persona se fue antes de pagar.',
  'Se escaneó el QR de otra persona.',
] as const;

const MAX_VISIT_AGE_DAYS = 195;
/** Visitas mínimas de un comercio de popularidad 1; los demás, proporcional (ver `generateVisits`). */
const MIN_VISITS_PER_POPULARITY = 26;

export interface ActivityContext {
  rng: Rng;
  clock: SeedClock;
  people: readonly PersonRt[];
  merchants: readonly MerchantRt[];
}

export interface ActivityOutput {
  visits: VisitRt[];
  qrTokens: QrTokenRow[];
  stamps: StampRt[];
  redemptions: RedemptionRow[];
}

const visitKey = (customerId: string, merchantId: string, businessDate: string): string =>
  `${customerId}|${merchantId}|${businessDate}`;

export function generateVisits(ctx: ActivityContext): VisitRt[] {
  const { clock, merchants, people } = ctx;
  const visits: VisitRt[] = [];
  const taken = new Set<string>();
  const merchantByKey = new Map(merchants.map((merchant) => [merchant.seed.key, merchant]));

  const add = (
    rng: Rng,
    person: PersonRt,
    merchant: MerchantRt,
    createdAt: Date,
    localHour: number,
  ): VisitRt | null => {
    const businessDate = clock.businessDate(createdAt);
    const key = visitKey(person.id, merchant.id, businessDate);
    if (taken.has(key)) return null; // RN-02: un día de negocio, una visita
    taken.add(key);
    const id = seedId(`visit:${person.seed.key}:${merchant.seed.key}:${businessDate}`);
    const method = rng.chance(0.65) ? 'customer_shows' : 'customer_scans';
    const visit: VisitRt = {
      id,
      person,
      merchant,
      createdAt,
      businessDate,
      method,
      // RN-08: quien valida es del comercio y nunca el propio cliente.
      staffId: rng.pick(merchant.memberIds),
      jti: seedId(`qr:${id}`),
      localHour,
      voided: null,
    };
    visits.push(visit);
    return visit;
  };

  const localTime = (rng: Rng, merchant: MerchantRt, daysAgo: number): [Date, number] => {
    const window = rng.pick(HOUR_WINDOWS[merchant.seed.type]);
    const hour = rng.int(window[0], window[1]);
    return [clock.localInstant(daysAgo, hour, rng.int(0, 59)), hour];
  };

  for (const person of people) {
    const { activity } = person.seed;
    if (activity === 'none' || person.seed.unverified) continue;
    const rng = ctx.rng.fork(`visits:${person.seed.key}`);
    const isAna = person.seed.key === DEMO_CUSTOMER;

    // Comercios habituales: pesan más los más populares y el primero que se elige.
    const pool = ctx.merchants.filter(
      (merchant) =>
        !person.memberOf.has(merchant.id) && !(isAna && merchant.seed.key === DEMO_MERCHANT_A),
    );
    const favorites: MerchantRt[] = [];
    const wanted = rng.int(...FAVORITE_COUNT[activity]);
    while (favorites.length < wanted && pool.length > 0) {
      const chosen = rng.weighted(pool, (merchant) => merchant.seed.popularity);
      favorites.push(chosen);
      pool.splice(pool.indexOf(chosen), 1);
    }
    const loyalty = new Map(favorites.map((merchant, index) => [merchant, Math.max(1, 4 - index)]));

    let visitsAtB = 0;
    const total = rng.int(...VISIT_COUNT[activity]);
    for (let index = 0; index < total && favorites.length > 0; index += 1) {
      const merchant = rng.weighted(favorites, (candidate) => loyalty.get(candidate) ?? 1);
      if (isAna && merchant.seed.key === DEMO_MERCHANT_B) {
        if (visitsAtB >= ANA_MAX_VISITS_AT_B) continue;
        visitsAtB += 1;
      }
      const maxDays = Math.min(
        MAX_VISIT_AGE_DAYS,
        person.seed.joinedDaysAgo - 1,
        merchant.seed.joinedDaysAgo - 1,
      );
      if (maxDays < 1) continue;
      // Más visitas recientes que antiguas.
      const daysAgo = Math.min(maxDays, 1 + Math.floor(rng.next() ** 1.5 * maxDays));
      const [createdAt, hour] = localTime(rng, merchant, daysAgo);
      add(rng, person, merchant, createdAt, hour);
    }

    // Guion: Ana viene de canjear un café (10 sellos) y suma 9 más: le falta uno.
    if (isAna) {
      const merchantA = merchantByKey.get(DEMO_MERCHANT_A);
      if (!merchantA) throw new Error('Falta el comercio A del guion');
      const days = rng.sample(
        Array.from({ length: 100 }, (_, offset) => offset + 4),
        ANA_VISITS_AT_A,
      );
      for (const daysAgo of days) {
        const [createdAt, hour] = localTime(rng, merchantA, daysAgo);
        add(rng, person, merchantA, createdAt, hour);
      }
    }
  }

  // Cobertura: el azar deja comercios con pocas visitas. Cada uno llega a un mínimo según su
  // popularidad, con clientes frecuentes. Nunca Ana: su historial está fijado por el guion.
  const coverageRng = ctx.rng.fork('visits:coverage');
  const frequent = people.filter(
    (person) =>
      (person.seed.activity === 'heavy' || person.seed.activity === 'regular') &&
      person.seed.key !== DEMO_CUSTOMER,
  );
  for (const merchant of merchants) {
    const target = Math.round(MIN_VISITS_PER_POPULARITY * merchant.seed.popularity);
    let count = visits.filter((visit) => visit.merchant === merchant).length;
    const eligible = frequent.filter((person) => !person.memberOf.has(merchant.id));
    for (let attempt = 0; count < target && attempt < target * 8; attempt += 1) {
      const person = coverageRng.pick(eligible);
      const maxDays = Math.min(
        MAX_VISIT_AGE_DAYS,
        person.seed.joinedDaysAgo - 1,
        merchant.seed.joinedDaysAgo - 1,
      );
      if (maxDays < 1) continue;
      const daysAgo = Math.min(maxDays, 1 + Math.floor(coverageRng.next() ** 1.5 * maxDays));
      const [createdAt, hour] = localTime(coverageRng, merchant, daysAgo);
      if (add(coverageRng, person, merchant, createdAt, hour)) count += 1;
    }
  }

  // Visitas de hoy, para que el panel del dueño y la caja tengan movimiento. Nunca de Ana (RN-02).
  const todayRng = ctx.rng.fork('visits:today');
  const regulars = people.filter(
    (person) =>
      (person.seed.activity === 'heavy' || person.seed.activity === 'regular') &&
      person.seed.key !== DEMO_CUSTOMER,
  );
  const todayTargets: MerchantRt[] = [
    ...Array<string>(4).fill(DEMO_MERCHANT_A),
    ...Array<string>(3).fill(DEMO_MERCHANT_B),
  ].flatMap((key) => merchantByKey.get(key) ?? []);
  todayTargets.push(
    ...todayRng.sample(
      merchants.filter((merchant) => merchant.seed.joinedDaysAgo > 30),
      6,
    ),
  );
  for (const merchant of todayTargets) {
    const person = todayRng.pick(
      regulars.filter((candidate) => !candidate.memberOf.has(merchant.id)),
    );
    const createdAt = addMs(clock.now, -todayRng.int(25, 420) * MINUTE);
    const localHour = clock.localHour(createdAt);
    add(todayRng, person, merchant, createdAt, localHour);
  }

  return visits.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

/** RN-25: unas pocas visitas se anulan, dentro de las 24 h, por el dueño del comercio. */
export function voidSomeVisits(
  ctx: ActivityContext,
  visits: readonly VisitRt[],
  count = 6,
): VisitRt[] {
  const rng = ctx.rng.fork('voids');
  const candidates = visits.filter(
    (visit) =>
      visit.person.seed.key !== DEMO_CUSTOMER &&
      visit.merchant.seed.joinedDaysAgo > 30 &&
      ctx.clock.daysSince(visit.createdAt) >= 2,
  );
  const chosen = rng.sample(candidates, count);
  for (const visit of chosen) {
    visit.voided = {
      // Pasan al menos 3 h: la reseña de una visita anulada se escribió antes, nunca después.
      at: addMs(visit.createdAt, rng.int(3 * 60, 20 * 60) * MINUTE),
      by: visit.merchant.ownerId,
      reason: rng.pick(VOID_REASONS),
    };
  }
  return chosen;
}

export function buildQrTokens(visits: readonly VisitRt[]): QrTokenRow[] {
  return visits.map((visit): QrTokenRow => {
    const issuedAt = addMs(visit.createdAt, -20_000);
    const base = {
      jti: visit.jti,
      issuedAt,
      expiresAt: addMs(issuedAt, 60_000),
      usedAt: visit.createdAt,
    }; // RN-03
    return visit.method === 'customer_shows'
      ? // El cliente muestra su QR y la caja lo escanea.
        { ...base, type: 'customer', customerId: visit.person.id, usedBy: visit.staffId }
      : // La caja muestra el QR del comercio y el cliente lo escanea.
        {
          ...base,
          type: 'merchant',
          merchantId: visit.merchant.id,
          issuedBy: visit.staffId,
          usedBy: visit.person.id,
        };
  });
}

export function buildStamps(visits: readonly VisitRt[]): StampRt[] {
  return visits.map((visit) => ({
    id: seedId(`stamp:${visit.id}`),
    visit,
    createdAt: visit.createdAt,
    expiresAt: addMs(visit.createdAt, visit.merchant.seed.expirationDays * DAY), // RN-06
    redemptionId: null,
  }));
}

const REDEMPTION_STATUS_WEIGHTS = [
  ['delivered', 78],
  ['cancelled', 10],
  ['expired', 12],
] as const;

/**
 * Canjes por cliente y comercio, en orden de tiempo. Solo uno entregado consume sellos: los que
 * vencen primero (RN-09). Cancelados y vencidos no tocan el saldo (RN-07). No deja ninguno
 * pendiente: un pendiente vence a los 15 minutos.
 */
export function buildRedemptions(
  ctx: ActivityContext,
  stamps: readonly StampRt[],
): RedemptionRow[] {
  const { clock } = ctx;
  const rows: RedemptionRow[] = [];
  const pairs = new Map<string, StampRt[]>();
  for (const stamp of stamps) {
    if (stamp.visit.voided) continue; // los sellos anulados no cuentan (RN-25)
    const key = `${stamp.visit.person.id}|${stamp.visit.merchant.id}`;
    pairs.set(key, [...(pairs.get(key) ?? []), stamp]);
  }

  for (const [pair, pairStamps] of pairs) {
    const [first] = pairStamps;
    if (!first) continue;
    const { person, merchant } = first.visit;
    const rewards = merchant.rewards.filter((reward) => reward.active);
    if (rewards.length === 0) continue;
    const rng = ctx.rng.fork(`redemptions:${pair}`);
    const isDemoPair = person.seed.key === DEMO_CUSTOMER && merchant.seed.key === DEMO_MERCHANT_A;

    const available: StampRt[] = [];
    let made = 0;
    for (const stamp of [...pairStamps].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
    )) {
      available.push(stamp);
      // Ana (guion): canjea una sola vez, justo al juntar 10, y le quedan 9.
      if (isDemoPair && (made > 0 || available.length < DEMO_REWARD_COST)) continue;
      const requestedAt = addMs(stamp.createdAt, rng.int(2, 9) * HOUR);
      if (requestedAt.getTime() > clock.now.getTime() - 30 * MINUTE) continue;
      const usable = available.filter((candidate) => candidate.expiresAt > requestedAt);
      const affordable = isDemoPair
        ? rewards.filter((reward) => reward.key === DEMO_REWARD_KEY)
        : rewards.filter((reward) => reward.stampCost <= usable.length);
      if (affordable.length === 0 || (!isDemoPair && !rng.chance(0.55))) continue;

      const reward = rng.pick(affordable);
      const status = isDemoPair
        ? 'delivered'
        : rng.weighted(REDEMPTION_STATUS_WEIGHTS, ([, weight]) => weight)[0];
      const id = seedId(`redemption:${pair}:${made}`);
      const row: RedemptionRow = {
        id,
        customerId: person.id,
        merchantId: merchant.id,
        rewardId: reward.id,
        stampCost: reward.stampCost,
        code: String(rng.int(0, 999_999)).padStart(6, '0'),
        status,
        createdAt: requestedAt,
        expiresAt: addMs(requestedAt, 15 * MINUTE), // RN-07
      };
      if (status === 'delivered') {
        row.deliveredBy = rng.pick(merchant.memberIds);
        row.deliveredAt = addMs(requestedAt, rng.int(3, 9) * MINUTE);
        // RN-09: se consumen los sellos que vencen antes.
        const consumed = [...usable]
          .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
          .slice(0, reward.stampCost);
        for (const used of consumed) {
          used.redemptionId = id;
          available.splice(available.indexOf(used), 1);
        }
      } else if (status === 'cancelled') {
        row.cancelledAt = addMs(requestedAt, rng.int(2, 10) * MINUTE);
      }
      rows.push(row);
      made += 1;
      if (made >= 3) break;
    }
  }
  return rows;
}
