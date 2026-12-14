// Tercera parte del generador del seed (#104): reseñas con sus platos, fotos, respuestas del dueño
// y denuncias. Toda reseña sale de una visita verificada y hay una por visita (RN-10, RN-11), se
// escribe dentro de los 7 días (RN-12) y se edita dentro de las 48 h (RN-13).
import { DEMO_MERCHANT_A, DEMO_MERCHANT_B } from './catalog/merchants.ts';
import {
  flagReasons,
  itemComments,
  itemTags,
  ownerReplies,
  VOIDED_VISIT_FLAG_REASON,
} from './catalog/reviews.ts';
import { addMs, DAY, HOUR, MINUTE } from './clock.ts';
import type { ActivityContext } from './generate-activity.ts';
import { seedId } from './ids.ts';
import { composeReviewText, toScore, type ReviewedItem } from './review-text.ts';
import type {
  ItemRt,
  PersonRt,
  ReviewFlagRow,
  ReviewMenuItemRow,
  ReviewPhotoRow,
  ReviewReplyRow,
  ReviewRow,
  ReviewRt,
  SeedImage,
  VisitRt,
} from './seed-types.ts';

const REVIEW_TAGS_POSITIVE = [
  'friendly_staff',
  'fast',
  'generous_portions',
  'good_value',
  'nice_ambience',
] as const;
const MEAL_TIMES = [
  [11, 'breakfast'],
  [15, 'lunch'],
  [19, 'afternoon_snack'],
  [23, 'dinner'],
] as const;
const OCCASIONS = ['solo', 'couple', 'family', 'friends', 'work'] as const;
const WAIT_TIMES = {
  good: ['under_10', 'from_10_to_20'],
  fair: ['from_10_to_20', 'from_20_to_40'],
  bad: ['from_20_to_40', 'over_40'],
} as const;
// Rango de gasto por persona (en pesos) para cada rango de precio del comercio.
const SPEND_PESOS = [
  [2_500, 7_000],
  [7_000, 14_000],
  [14_000, 24_000],
  [24_000, 40_000],
] as const;
const CUSTOM_DISH_NAMES = ['Agua con gas', 'Postre del día', 'Porción de torta', 'Café con leche'];
const HIDDEN_REASON = 'Incumple las normas de la comunidad.';

const MAX_REVIEWS_NEW_MERCHANT = 2; // RN-14: tienen que seguir como "Nuevo" (menos de 3)
const PHOTO_CHANCE = 0.15;
const PHOTO_CHANCE_DEMO_A = 0.5;
const DEMO_MERCHANTS: ReadonlySet<string> = new Set([DEMO_MERCHANT_A, DEMO_MERCHANT_B]);
const DEMO_REVIEW_BOOST = 1.5; // A y B se reseñan más: son los de la demo
const STAR_DISH_B = 'asado-de-tira';
const MIN_STAR_DISH_REVIEWS = 14;
const MIN_PHOTO_REVIEWS_A = 5;
// Mínimo de reseñas (con margen para las que se ocultan o borran): A y B más, el resto 6.
const MIN_REVIEWS_DEFAULT = 6;
const MIN_REVIEWS_PER_MERCHANT: Record<string, number> = {
  [DEMO_MERCHANT_A]: 16,
  [DEMO_MERCHANT_B]: 22,
};

export interface ReviewsContext extends ActivityContext {
  visits: readonly VisitRt[];
  adminId: string;
}

export interface ReviewsOutput {
  reviews: ReviewRow[];
  reviewMenuItems: ReviewMenuItemRow[];
  reviewPhotos: ReviewPhotoRow[];
  reviewReplies: ReviewReplyRow[];
  reviewFlags: ReviewFlagRow[];
  images: SeedImage[];
  /** Las reseñas con su estado final, para los agregados. */
  state: ReviewRt[];
}

const firstName = (person: PersonRt): string => person.seed.name.split(' ')[0] ?? person.seed.name;

function mealTimeOf(hour: number): (typeof MEAL_TIMES)[number][1] | 'late_night' {
  for (const [until, meal] of MEAL_TIMES) if (hour < until) return meal;
  return 'late_night';
}

export function generateReviews(ctx: ReviewsContext): ReviewsOutput {
  const { clock, visits } = ctx;
  const reviews: ReviewRow[] = [];
  const reviewMenuItems: ReviewMenuItemRow[] = [];
  const reviewPhotos: ReviewPhotoRow[] = [];
  const reviewReplies: ReviewReplyRow[] = [];
  const images: SeedImage[] = [];
  const state: ReviewRt[] = [];
  const perMerchant = new Map<string, number>();

  // Al menos una visita anulada queda con reseña: la denuncia automática de RN-25 se ve en el panel.
  const forced = visits.find((visit) => visit.voided) ?? null;

  const reviewedVisits = new Set<string>();
  let starDishReviews = 0; // reseñas del comercio B que incluyen el asado
  let photoReviewsA = 0; // reseñas del comercio A con fotos

  // `guaranteed` salta el azar: lo usan las reseñas que el guion necesita sí o sí.
  const tryReview = (visit: VisitRt, guaranteed: boolean): boolean => {
    const { person, merchant } = visit;
    const rng = ctx.rng.fork(`review:${visit.id}`);
    const isForced = visit === forced;
    const isDemo = DEMO_MERCHANTS.has(merchant.seed.key);
    const rate = Math.min(0.9, person.seed.reviewRate * (isDemo ? DEMO_REVIEW_BOOST : 1));
    if (reviewedVisits.has(visit.id)) return false;
    if (!isForced && !guaranteed && !rng.chance(rate)) return false;
    if (merchant.seed.joinedDaysAgo < 30) {
      if ((perMerchant.get(merchant.id) ?? 0) >= MAX_REVIEWS_NEW_MERCHANT) return false;
    }

    // Se escribe entre 20 minutos y 5 días después, casi siempre dentro del primer día.
    let delay = 20 + Math.floor(rng.next() ** 2 * 7_200);
    if (
      isForced ||
      (visit.voided && delay * MINUTE >= visit.voided.at.getTime() - visit.createdAt.getTime())
    ) {
      delay = rng.int(20, 120); // antes de la anulación, que pasa pasadas las 3 h
    }
    const createdAt = addMs(visit.createdAt, delay * MINUTE);
    if (createdAt.getTime() > clock.now.getTime() - MINUTE) return false;

    const reviewId = seedId(`review:${visit.id}`);
    const overall = toScore(rng.normal(merchant.seed.quality + person.seed.mood, 0.75));

    // Platos reseñados: los de la casa pesan más, y en el comercio B el asado manda (guion).
    const menu = merchant.items.filter((item) => !item.archived && item.available);
    const dishCount = rng.chance(0.5) ? 1 : rng.chance(0.6) ? 2 : 3;
    const chosen: ItemRt[] = [];
    const pool = [...menu];
    // Guion: el asado de la casa es el plato más reseñado del comercio B, y de forma segura.
    const starDish =
      merchant.seed.key === DEMO_MERCHANT_B
        ? menu.find((item) => item.key === STAR_DISH_B)
        : undefined;
    if (starDish && (starDishReviews < MIN_STAR_DISH_REVIEWS || rng.chance(0.7))) {
      chosen.push(starDish);
      pool.splice(pool.indexOf(starDish), 1);
    }
    while (chosen.length < dishCount && pool.length > 0) {
      const boost = merchant.seed.key === DEMO_MERCHANT_B ? 8 : 4;
      const item = rng.weighted(pool, (candidate) => (candidate.signature ? boost : 1));
      chosen.push(item);
      pool.splice(pool.indexOf(item), 1);
    }
    if (chosen.length === 0) return false;
    const reviewed: (ReviewedItem & { item: ItemRt })[] = chosen.map((item) => ({
      item,
      key: item.key,
      name: item.name,
      score: toScore(overall + rng.int(-1, 1) * (rng.chance(0.4) ? 1 : 0)),
    }));

    const { title, body } = composeReviewText(rng, {
      type: merchant.seed.type,
      overall,
      items: reviewed,
    });

    const row: ReviewRow = {
      id: reviewId,
      visitId: visit.id,
      customerId: person.id,
      merchantId: merchant.id,
      overall,
      mealTime: rng.chance(0.8) ? mealTimeOf(visit.localHour) : null,
      serviceMode: rng.chance(0.85)
        ? rng.pick([
            'dine_in',
            'dine_in',
            'dine_in',
            ...(merchant.seed.services.includes('takeaway') ? (['takeaway'] as const) : []),
            ...(merchant.seed.services.includes('delivery') ? (['delivery'] as const) : []),
          ])
        : null,
      occasion: rng.chance(0.7) ? rng.pick(OCCASIONS) : null,
      waitTime: rng.chance(0.6)
        ? rng.pick(
            overall >= 4 ? WAIT_TIMES.good : overall === 3 ? WAIT_TIMES.fair : WAIT_TIMES.bad,
          )
        : null,
      title,
      body,
      tags: pickTags(rng, overall, merchant.seed.type, merchant.seed.services),
      createdAt,
      status: 'published',
    };
    // Subpuntajes opcionales, cerca del general.
    const aspect = (probability: number) =>
      rng.chance(probability) ? toScore(overall + rng.int(-1, 1)) : null;
    row.food = aspect(0.8);
    row.service = aspect(0.7);
    row.ambience = aspect(0.5);
    row.cleanliness = aspect(0.4);
    row.valueForMoney = aspect(0.5);
    if (rng.chance(0.5)) {
      const [low, high] = SPEND_PESOS[merchant.seed.priceRange - 1] ?? SPEND_PESOS[1];
      row.spendPerPersonCents = Math.round(rng.int(low, high) / 500) * 500 * 100;
    }
    row.wouldReturn = rng.chance(0.8)
      ? overall >= 4
        ? true
        : overall <= 2
          ? false
          : rng.chance(0.5)
      : null;

    let deleted = false;
    if (!isForced && !visit.voided && rng.chance(0.02)) {
      row.deletedAt = addMs(createdAt, rng.int(1, 10) * DAY);
      if (row.deletedAt.getTime() > clock.now.getTime()) row.deletedAt = clock.now;
      deleted = true;
    }
    if (!deleted && rng.chance(0.1)) {
      const editedAt = addMs(createdAt, rng.int(1, 40) * HOUR); // RN-13: hasta 48 h
      if (editedAt.getTime() < clock.now.getTime()) row.editedAt = editedAt;
    }
    reviews.push(row);
    reviewedVisits.add(visit.id);
    if (!deleted && starDish && chosen[0] === starDish) starDishReviews += 1;
    state.push({ id: reviewId, visit, overall, createdAt, status: 'published', deleted });
    perMerchant.set(merchant.id, (perMerchant.get(merchant.id) ?? 0) + 1);

    // RN-10: al menos un plato. A veces uno de los platos es "otro", escrito a mano.
    reviewed.forEach(({ item, score }, index) => {
      const custom = reviewed.length > 1 && index === reviewed.length - 1 && rng.chance(0.05);
      reviewMenuItems.push({
        id: seedId(`review-item:${reviewId}:${index}`),
        reviewId,
        merchantId: merchant.id,
        menuItemId: custom ? null : item.id,
        customName: custom ? rng.pick(CUSTOM_DISH_NAMES) : null,
        score,
        tags: rng.chance(0.4) ? rng.sample(itemTags[score], rng.int(1, 2)) : [],
        comment: rng.chance(0.5) ? rng.pick(itemComments[score]) : null,
        recommends: score >= 4,
      });
    });

    // RN-17: hasta 3 fotos; las del plato que se reseñó, que ya están en el menú.
    if (!deleted) {
      const photos = [...new Set(reviewed.flatMap(({ item }) => (item.photo ? [item.photo] : [])))];
      const isA = merchant.seed.key === DEMO_MERCHANT_A;
      const chance = isA ? PHOTO_CHANCE_DEMO_A : PHOTO_CHANCE;
      // Guion: la ficha del comercio A muestra reseñas con fotos, sí o sí.
      const wantsPhotos = (isA && photoReviewsA < MIN_PHOTO_REVIEWS_A) || rng.chance(chance);
      if (photos.length > 0 && wantsPhotos) {
        if (isA) photoReviewsA += 1;
        rng.sample(photos, rng.int(1, 3)).forEach((photo, order) => {
          const path = `reviews/${reviewId}/${seedId(`image:${reviewId}:photo:${order}`)}.webp`;
          reviewPhotos.push({
            id: seedId(`review-photo:${reviewId}:${order}`),
            reviewId,
            url: path,
            sortOrder: order,
            createdAt,
          });
          images.push({ path, asset: `menu/${photo}.webp` });
        });
      }
    }

    // RN-18: responde el dueño del comercio, a una de cada cuatro reseñas.
    if (!deleted && rng.chance(0.25)) {
      const repliedAt = addMs(createdAt, rng.int(1, 72) * HOUR);
      if (repliedAt.getTime() < clock.now.getTime()) {
        const template = rng.pick(ownerReplies[overall]);
        reviewReplies.push({
          reviewId,
          userId: merchant.ownerId,
          body: template.replaceAll('{name}', firstName(person)),
          createdAt: repliedAt,
        });
      }
    }
    return true;
  };

  for (const visit of visits) tryReview(visit, false);

  // Ningún comercio que no sea nuevo se queda con menos reseñas que el mínimo: así "Nuevo"
  // (menos de 3, RN-14) es solo de los recién sumados, y no cambia según la fecha de la corrida.
  for (const merchant of ctx.merchants) {
    if (merchant.seed.joinedDaysAgo < 30) continue;
    const minimum = MIN_REVIEWS_PER_MERCHANT[merchant.seed.key] ?? MIN_REVIEWS_DEFAULT;
    const rng = ctx.rng.fork(`review-minimum:${merchant.seed.key}`);
    const spare = rng.shuffle(
      visits.filter((visit) => visit.merchant === merchant && !visit.voided),
    );
    for (const visit of spare) {
      if ((perMerchant.get(merchant.id) ?? 0) >= minimum) break;
      tryReview(visit, true);
    }
  }

  const reviewFlags = moderate(ctx, reviews, state, reviewReplies, forced);
  return { reviews, reviewMenuItems, reviewPhotos, reviewReplies, reviewFlags, images, state };
}

function pickTags(
  rng: ActivityContext['rng'],
  overall: number,
  type: string,
  services: readonly string[],
): string[] {
  if (overall <= 2) return [];
  const pool: string[] = [...REVIEW_TAGS_POSITIVE];
  if (['restaurant', 'ice_cream_shop', 'fast_food'].includes(type)) pool.push('family_friendly');
  if (type === 'cafe' && services.includes('wifi')) pool.push('work_friendly');
  const count = overall >= 4 ? rng.int(0, 3) : rng.int(0, 1);
  return rng.sample(pool, count);
}

/**
 * Denuncias (RN-16) y la automática de una visita anulada con reseña (RN-25). Una denuncia
 * aceptada oculta la reseña y quita su respuesta; las demás la dejan publicada.
 */
function moderate(
  ctx: ReviewsContext,
  reviews: ReviewRow[],
  state: ReviewRt[],
  replies: ReviewReplyRow[],
  forced: VisitRt | null,
): ReviewFlagRow[] {
  const { clock } = ctx;
  const rng = ctx.rng.fork('moderation');
  const flags: ReviewFlagRow[] = [];
  const customers = ctx.people.filter(
    (person) =>
      person.seed.kind === 'customer' && !person.seed.unverified && person.seed.activity !== 'none',
  );

  // RN-25: toda reseña de una visita anulada tiene su denuncia, a nombre del dueño.
  for (const review of state) {
    const { voided } = review.visit;
    if (!voided) continue;
    flags.push({
      id: seedId(`flag:${review.id}:voided`),
      reviewId: review.id,
      userId: review.visit.merchant.ownerId,
      reason: VOIDED_VISIT_FLAG_REASON,
      status: 'open',
      createdAt: voided.at, // nace al anular la visita, que pasa después de escribir la reseña
    });
  }
  if (forced && !flags.some((flag) => flag.reviewId === seedId(`review:${forced.id}`))) {
    throw new Error('La visita anulada del guion quedó sin reseña ni denuncia');
  }

  // El resto: reseñas viejas de comercios que no son del guion.
  const candidates = state.filter(
    (review) =>
      !review.deleted &&
      !review.visit.voided &&
      review.visit.merchant.seed.key !== DEMO_MERCHANT_A &&
      review.visit.merchant.seed.key !== DEMO_MERCHANT_B &&
      clock.daysSince(review.createdAt) >= 6,
  );
  const plan = [
    'open',
    'open',
    'open',
    'open',
    'accepted',
    'accepted',
    'accepted',
    'rejected',
    'rejected',
    'rejected',
  ] as const;
  const picked = rng.sample(candidates, plan.length);
  picked.forEach((review, index) => {
    const status = plan[index] ?? 'open';
    const flaggers = customers.filter((person) => person.id !== review.visit.person.id);
    const flagger = rng.chance(0.3) ? { id: review.visit.merchant.ownerId } : rng.pick(flaggers);
    const createdAt = addMs(review.createdAt, rng.int(1, 4) * DAY);
    const flag: ReviewFlagRow = {
      id: seedId(`flag:${review.id}`),
      reviewId: review.id,
      userId: flagger.id,
      reason: rng.pick(flagReasons),
      status,
      createdAt,
    };
    if (status !== 'open') {
      // La resuelve el admin (RN-16).
      flag.resolvedBy = ctx.adminId;
      flag.resolvedAt = addMs(createdAt, rng.int(1, 2) * DAY);
    }
    flags.push(flag);

    if (status === 'accepted') {
      const row = reviews.find((candidate) => candidate.id === review.id);
      if (row && flag.resolvedAt) {
        row.status = 'hidden';
        row.hiddenAt = flag.resolvedAt;
        row.hiddenBy = ctx.adminId;
        row.hiddenReason = HIDDEN_REASON;
      }
      review.status = 'hidden';
      const replyIndex = replies.findIndex((reply) => reply.reviewId === review.id);
      if (replyIndex >= 0) replies.splice(replyIndex, 1);
    }
  });
  return flags;
}
