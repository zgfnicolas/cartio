// Generador del seed de demo (#104): arma en memoria todas las filas, sin tocar la base. Es una
// función pura de `now` (y de los hashes): con la misma entrada da exactamente las mismas filas,
// así el seed es idempotente y los tests pueden comprobar sus reglas sin una base.
import { isImagePath } from '../../lib/storage/storage.ts';
import { places as placeCatalog } from './catalog/places.ts';
import { searchSynonyms as searchSynonymCatalog } from './catalog/search-synonyms.ts';
import { assistantQuestions } from './catalog/reviews.ts';
import { addMs, createClock, DAY, HOUR } from './clock.ts';
import {
  buildQrTokens,
  buildRedemptions,
  buildStamps,
  generateVisits,
  voidSomeVisits,
} from './generate-activity.ts';
import { generateCatalog, MERCHANT_TYPES } from './generate-catalog.ts';
import { generateReviews } from './generate-reviews.ts';
import { redactSeedReviews } from './redact-reviews.ts';
import { seedId } from './ids.ts';
import { createRng } from './random.ts';
import type {
  AssistantQueryRow,
  FavoriteRow,
  MenuCategoryRow,
  MenuItemRow,
  MerchantMemberRow,
  MerchantRow,
  MerchantRt,
  MerchantTypeRow,
  OpeningHoursRow,
  PersonRt,
  PlaceRow,
  QrTokenRow,
  RedemptionRow,
  ReviewFlagRow,
  ReviewMenuItemRow,
  ReviewPhotoRow,
  ReviewReplyRow,
  ReviewRow,
  RewardRow,
  SearchSynonymRow,
  SeedImage,
  StampProgramRow,
  StampRow,
  UserRow,
  VisitRow,
} from './seed-types.ts';

/** Semilla fija: la misma demo en cada corrida. Cambiarla cambia todos los datos al azar. */
export const SEED = 20_261_213;
export const BUSINESS_TZ = 'America/Argentina/Buenos_Aires';

export interface GenerateOptions {
  now: Date;
  timeZone?: string;
  passwordHashes: { demo: string; admin: string };
}

export interface SeedData {
  people: PersonRt[];
  merchants: MerchantRt[];
  merchantTypes: MerchantTypeRow[];
  users: UserRow[];
  merchantRows: MerchantRow[];
  stampPrograms: StampProgramRow[];
  openingHours: OpeningHoursRow[];
  members: MerchantMemberRow[];
  categories: MenuCategoryRow[];
  menuItems: MenuItemRow[];
  rewards: RewardRow[];
  qrTokens: QrTokenRow[];
  visits: VisitRow[];
  stamps: StampRow[];
  redemptions: RedemptionRow[];
  reviews: ReviewRow[];
  reviewMenuItems: ReviewMenuItemRow[];
  reviewPhotos: ReviewPhotoRow[];
  reviewReplies: ReviewReplyRow[];
  reviewFlags: ReviewFlagRow[];
  favorites: FavoriteRow[];
  places: PlaceRow[];
  searchSynonyms: SearchSynonymRow[];
  assistantQueries: AssistantQueryRow[];
  /** Todas las imágenes que el seed sube al bucket. */
  images: SeedImage[];
}

export function generateSeed(options: GenerateOptions): SeedData {
  const rng = createRng(SEED);
  const clock = createClock(options.now, options.timeZone ?? BUSINESS_TZ);

  const catalog = generateCatalog(rng.fork('catalog'), clock, options.passwordHashes);
  const admin = catalog.people.find((person) => person.seed.role === 'admin');
  if (!admin) throw new Error('Falta el admin en people.ts');

  const activity = {
    rng: rng.fork('activity'),
    clock,
    people: catalog.people,
    merchants: catalog.merchants,
  };
  const visits = generateVisits(activity);
  voidSomeVisits(activity, visits);
  const qrTokens = buildQrTokens(visits);
  const stampState = buildStamps(visits);
  const redemptions = buildRedemptions(activity, stampState);
  const reviewOutput = generateReviews({ ...activity, visits, adminId: admin.id });
  redactSeedReviews({
    merchants: catalog.merchantRows,
    menuItems: catalog.items,
    reviews: reviewOutput.reviews,
    reviewMenuItems: reviewOutput.reviewMenuItems,
    reviewReplies: reviewOutput.reviewReplies,
  });

  // Los agregados los calcula el seed, no la base (no hay triggers): solo reseñas publicadas y
  // no borradas (RN-14). Las CHECK de merchants y menu_items exigen que cierren.
  const counted = new Set(
    reviewOutput.state
      .filter((review) => review.status === 'published' && !review.deleted)
      .map((review) => review.id),
  );
  const merchantTotals = new Map<string, { count: number; sum: number }>();
  const itemTotals = new Map<string, { count: number; sum: number }>();
  const bump = (totals: typeof merchantTotals, id: string, score: number) => {
    const current = totals.get(id) ?? { count: 0, sum: 0 };
    totals.set(id, { count: current.count + 1, sum: current.sum + score });
  };
  for (const review of reviewOutput.reviews) {
    if (counted.has(review.id ?? '')) bump(merchantTotals, review.merchantId, review.overall);
  }
  for (const entry of reviewOutput.reviewMenuItems) {
    if (counted.has(entry.reviewId) && entry.menuItemId)
      bump(itemTotals, entry.menuItemId, entry.score);
  }
  for (const row of catalog.merchantRows) {
    const total = merchantTotals.get(row.id ?? '');
    row.reviewCount = total?.count ?? 0;
    row.scoreSum = total?.sum ?? 0;
  }
  for (const row of catalog.items) {
    const total = itemTotals.get(row.id ?? '');
    row.reviewCount = total?.count ?? 0;
    row.scoreSum = total?.sum ?? 0;
  }

  const visitRows: VisitRow[] = visits.map((visit) => ({
    id: visit.id,
    customerId: visit.person.id,
    merchantId: visit.merchant.id,
    method: visit.method,
    staffId: visit.staffId,
    tokenJti: visit.jti,
    businessDate: visit.businessDate,
    createdAt: visit.createdAt,
    voided: visit.voided !== null,
    voidedBy: visit.voided?.by ?? null,
    voidedAt: visit.voided?.at ?? null,
    voidReason: visit.voided?.reason ?? null,
  }));
  const stampRows: StampRow[] = stampState.map((stamp) => ({
    id: stamp.id,
    customerId: stamp.visit.person.id,
    merchantId: stamp.visit.merchant.id,
    visitId: stamp.visit.id,
    createdAt: stamp.createdAt,
    expiresAt: stamp.expiresAt,
    redemptionId: stamp.redemptionId,
    voidedAt: stamp.visit.voided?.at ?? null, // RN-25
  }));

  const images = [...catalog.images, ...reviewOutput.images];
  assertImages(images);

  return {
    people: catalog.people,
    merchants: catalog.merchants,
    users: catalog.users,
    merchantTypes: MERCHANT_TYPES,
    merchantRows: catalog.merchantRows,
    stampPrograms: catalog.stampPrograms,
    openingHours: catalog.openingHours,
    members: catalog.members,
    categories: catalog.categories,
    menuItems: catalog.items,
    rewards: catalog.rewards,
    qrTokens,
    visits: visitRows,
    stamps: stampRows,
    redemptions,
    reviews: reviewOutput.reviews,
    reviewMenuItems: reviewOutput.reviewMenuItems,
    reviewPhotos: reviewOutput.reviewPhotos,
    reviewReplies: reviewOutput.reviewReplies,
    reviewFlags: reviewOutput.reviewFlags,
    favorites: generateFavorites(activity, visitRows),
    places: generatePlaces(options.now),
    searchSynonyms: generateSearchSynonyms(options.now),
    assistantQueries: generateAssistantQueries(activity),
    images,
  };
}

/** Toda ruta que va a la base tiene que ser una que la API pueda convertir en URL (RN-17). */
function assertImages(images: readonly SeedImage[]): void {
  const seen = new Set<string>();
  for (const image of images) {
    if (!isImagePath(image.path)) throw new Error(`Ruta de imagen inválida: ${image.path}`);
    if (seen.has(image.path)) throw new Error(`Ruta de imagen repetida: ${image.path}`);
    seen.add(image.path);
  }
}

type SharedContext = {
  rng: ReturnType<typeof createRng>;
  clock: ReturnType<typeof createClock>;
  people: readonly PersonRt[];
  merchants: readonly MerchantRt[];
};

function generateFavorites(ctx: SharedContext, visits: readonly VisitRow[]): FavoriteRow[] {
  const rows: FavoriteRow[] = [];
  const visited = new Map<string, Set<string>>();
  for (const visit of visits) {
    const set = visited.get(visit.customerId) ?? new Set<string>();
    set.add(visit.merchantId);
    visited.set(visit.customerId, set);
  }
  for (const person of ctx.people) {
    if (person.seed.activity === 'none' || person.seed.unverified) continue;
    const rng = ctx.rng.fork(`favorites:${person.seed.key}`);
    const eligible = ctx.merchants.filter((merchant) => !person.memberOf.has(merchant.id));
    const been = eligible.filter((merchant) => visited.get(person.id)?.has(merchant.id));
    const chosen = new Set<MerchantRt>(rng.sample(been, rng.int(1, 4)));
    for (const merchant of rng.sample(eligible, rng.int(0, 2))) chosen.add(merchant);
    for (const merchant of chosen) {
      rows.push({
        customerId: person.id,
        merchantId: merchant.id,
        createdAt: addMs(
          ctx.clock.now,
          -rng.int(1, Math.max(1, person.seed.joinedDaysAgo - 1)) * DAY,
        ),
      });
    }
  }
  return rows;
}

// Lugares y zonas de Corrientes capital para el catálogo del asistente (#325).
function generatePlaces(createdAt: Date): PlaceRow[] {
  return placeCatalog.map((place) => ({
    id: seedId(`place:${place.slug}`),
    slug: place.slug,
    name: place.name,
    aliases: [...place.aliases],
    center: { x: place.lon, y: place.lat },
    radiusMeters: place.radiusMeters,
    createdAt,
  }));
}

// Diccionario curado de sinónimos y lunfardo para comprensión de consultas (#331).
function generateSearchSynonyms(createdAt: Date): SearchSynonymRow[] {
  return searchSynonymCatalog.map((entry) => ({
    id: seedId(`synonym:${entry.term}`),
    term: entry.term,
    targetKind: entry.targetKind,
    targetValue: entry.targetValue,
    createdAt,
  }));
}

// RN-31: el historial del asistente se guarda 30 días; el seed deja unas pocas consultas recientes.
function generateAssistantQueries(ctx: SharedContext): AssistantQueryRow[] {
  const rng = ctx.rng.fork('assistant');
  const rows: AssistantQueryRow[] = [];
  const askers = ctx.people.filter(
    (person) => person.seed.activity === 'heavy' && !person.seed.unverified,
  );
  askers.forEach((person) => {
    for (let index = 0; index < rng.int(1, 2); index += 1) {
      const sample = rng.pick(assistantQuestions);
      rows.push({
        id: seedId(`assistant:${person.seed.key}:${index}`),
        customerId: person.id,
        question: sample.question,
        answer: sample.answer,
        createdAt: addMs(ctx.clock.now, -(rng.int(1, 26) * DAY + rng.int(0, 20) * HOUR)),
      });
    }
  });
  return rows;
}
