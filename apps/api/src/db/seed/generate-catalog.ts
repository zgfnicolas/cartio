// Primera parte del generador del seed (#104): tipos de comercio, personas, comercios, horarios,
// equipos, menús y recompensas. Todo sale de `catalog/` con ids deterministas.
import {
  DEMO_MERCHANT_A,
  DEMO_MERCHANT_B,
  merchants as merchantCatalog,
} from './catalog/merchants.ts';
import { menuTemplates } from './catalog/menus.ts';
import { people as peopleCatalog } from './catalog/people.ts';
import { addMs, DAY, MINUTE, type SeedClock } from './clock.ts';
import { seedId } from './ids.ts';
import type { Rng } from './random.ts';
import type {
  ItemRt,
  MenuCategoryRow,
  MenuItemRow,
  MerchantMemberRow,
  MerchantRow,
  MerchantRt,
  MerchantTypeRow,
  OpeningHoursRow,
  PersonRt,
  RewardRow,
  RewardRt,
  SeedImage,
  StampProgramRow,
  UserRow,
} from './seed-types.ts';

export const MERCHANT_TYPES: MerchantTypeRow[] = [
  { slug: 'restaurant', name: 'Restaurante', sortOrder: 1 },
  { slug: 'cafe', name: 'Cafetería', sortOrder: 2 },
  { slug: 'ice_cream_shop', name: 'Heladería', sortOrder: 3 },
  { slug: 'fast_food', name: 'Comida rápida', sortOrder: 4 },
  { slug: 'bakery', name: 'Panadería', sortOrder: 5 },
];

// Los comercios del guion no esconden platos ni recompensas: la demo depende de ellos.
const DEMO_MERCHANTS: ReadonlySet<string> = new Set([DEMO_MERCHANT_A, DEMO_MERCHANT_B]);

// Para el rango de precio 2 los precios de `menus.ts` valen tal cual.
const PRICE_FACTOR = [0.75, 1, 1.3, 1.6] as const;

const imageFileId = (ownerId: string, kind: string, index = 0): string =>
  seedId(`image:${ownerId}:${kind}:${index}`);

export interface CatalogOutput {
  people: PersonRt[];
  merchants: MerchantRt[];
  users: UserRow[];
  merchantRows: MerchantRow[];
  stampPrograms: StampProgramRow[];
  openingHours: OpeningHoursRow[];
  members: MerchantMemberRow[];
  categories: MenuCategoryRow[];
  items: MenuItemRow[];
  rewards: RewardRow[];
  images: SeedImage[];
}

export function generateCatalog(
  rng: Rng,
  clock: SeedClock,
  hashes: { demo: string; admin: string },
): CatalogOutput {
  const images: SeedImage[] = [];

  // ── Personas ───────────────────────────────────────────────────────────────
  const people: PersonRt[] = peopleCatalog.map((seed) => ({
    seed,
    id: seedId(`user:${seed.key}`),
    memberOf: new Set<string>(),
  }));
  const personByKey = new Map(people.map((person) => [person.seed.key, person]));
  const requirePerson = (key: string): PersonRt => {
    const person = personByKey.get(key);
    if (!person) throw new Error(`El comercio usa a "${key}", que no está en people.ts`);
    return person;
  };

  const users: UserRow[] = people.map((person) => {
    const { seed } = person;
    const createdAt = addMs(clock.now, -seed.joinedDaysAgo * DAY);
    let photoUrl: string | null = null;
    if (seed.avatar) {
      photoUrl = `avatars/${person.id}/${imageFileId(person.id, 'avatar')}.png`;
      images.push({ path: photoUrl, asset: `avatars/${seed.key}.png` });
    }
    return {
      id: person.id,
      email: seed.email,
      passwordHash: seed.role === 'admin' ? hashes.admin : hashes.demo,
      name: seed.name,
      photoUrl,
      role: seed.role,
      // RN-22: la cuenta sin verificar no suma sellos ni reseña (la usa abril-toledo).
      emailVerifiedAt: seed.unverified ? null : addMs(createdAt, 5 * MINUTE),
      termsAcceptedAt: createdAt,
      createdAt,
      updatedAt: createdAt,
    };
  });

  // ── Comercios ──────────────────────────────────────────────────────────────
  const merchants: MerchantRt[] = [];
  const merchantRows: MerchantRow[] = [];
  const stampPrograms: StampProgramRow[] = [];
  const openingHours: OpeningHoursRow[] = [];
  const members: MerchantMemberRow[] = [];
  const categories: MenuCategoryRow[] = [];
  const itemRows: MenuItemRow[] = [];
  const rewardRows: RewardRow[] = [];

  for (const seed of merchantCatalog) {
    const merchantRng = rng.fork(`merchant:${seed.key}`);
    const id = seedId(`merchant:${seed.key}`);
    const createdAt = addMs(clock.now, -seed.joinedDaysAgo * DAY);
    const owner = requirePerson(seed.owner);
    const staff = seed.staff.map(requirePerson);
    for (const member of [owner, ...staff]) member.memberOf.add(id);

    const logoUrl = `merchants/${id}/logo/${imageFileId(id, 'logo')}.png`;
    const coverUrl = `merchants/${id}/cover/${imageFileId(id, 'cover')}.webp`;
    images.push(
      { path: logoUrl, asset: `logos/${seed.key}.png` },
      { path: coverUrl, asset: `covers/${seed.cover}.webp` },
    );

    merchantRows.push({
      id,
      name: seed.name,
      slug: seed.key,
      typeSlug: seed.type,
      description: seed.description,
      logoUrl,
      coverUrl,
      address: seed.address,
      location: { x: seed.location.lon, y: seed.location.lat }, // longitud, latitud
      paymentMethods: [...seed.paymentMethods],
      services: [...seed.services],
      priceRange: seed.priceRange,
      // Los agregados se calculan al final, con las reseñas publicadas (generate.ts).
      scoreSum: 0,
      reviewCount: 0,
      createdAt,
      updatedAt: createdAt,
    });
    stampPrograms.push({
      merchantId: id,
      expirationDays: seed.expirationDays,
      updatedAt: createdAt,
    });
    members.push(
      { userId: owner.id, merchantId: id, role: 'owner', createdAt },
      ...staff.map((person) => ({
        userId: person.id,
        merchantId: id,
        role: 'staff' as const,
        createdAt: addMs(createdAt, 2 * DAY),
      })),
    );

    for (const rule of seed.hours) {
      for (const day of rule.days) {
        for (const [opensAt, closesAt] of rule.slots) {
          openingHours.push({
            id: seedId(`hours:${seed.key}:${day}:${opensAt}`),
            merchantId: id,
            dayOfWeek: day,
            opensAt,
            closesAt,
          });
        }
      }
    }

    // ── Menú ──
    const template = menuTemplates[seed.menu];
    if (!template) throw new Error(`Falta la plantilla de menú "${seed.menu}"`);
    const rewardKeys = new Set(seed.rewards.map((reward) => reward.itemKey));
    const factor = PRICE_FACTOR[seed.priceRange - 1] ?? 1;
    const isDemoMerchant = DEMO_MERCHANTS.has(seed.key);

    const items: ItemRt[] = [];
    template.forEach((category, categoryIndex) => {
      // Cada comercio ofrece un subconjunto de la plantilla; platos fuertes y recompensas, siempre.
      const kept = category.items.filter(
        (item) =>
          isDemoMerchant ||
          rewardKeys.has(item.key) ||
          item.signature === true ||
          merchantRng.chance(0.8),
      );
      if (kept.length === 0) return;
      const categoryId = seedId(`category:${seed.key}:${category.name}`);
      categories.push({
        id: categoryId,
        merchantId: id,
        name: category.name,
        sortOrder: categoryIndex,
      });
      kept.forEach((item, itemIndex) => {
        const itemId = seedId(`item:${seed.key}:${item.key}`);
        const hasPhoto =
          item.photo !== undefined && (rewardKeys.has(item.key) || merchantRng.chance(0.85));
        const photoUrl = hasPhoto
          ? `menu-items/${itemId}/${imageFileId(itemId, 'photo')}.webp`
          : null;
        if (photoUrl && item.photo)
          images.push({ path: photoUrl, asset: `menu/${item.photo}.webp` });
        const available =
          item.signature === true || rewardKeys.has(item.key) || !merchantRng.chance(0.05);
        itemRows.push({
          id: itemId,
          merchantId: id,
          categoryId,
          name: item.name,
          description: item.description ?? null,
          priceCents: Math.round((item.price * factor) / 50) * 50 * 100,
          photoUrl,
          tags: [...(item.tags ?? [])],
          available,
          sortOrder: itemIndex,
          createdAt,
          updatedAt: createdAt,
        });
        items.push({
          key: item.key,
          id: itemId,
          name: item.name,
          photo: hasPhoto ? item.photo : undefined,
          signature: item.signature === true,
          archived: false,
          available,
        });
      });
    });

    const archive = (item: ItemRt) => {
      item.archived = true;
      item.available = false;
      const row = itemRows.find((candidate) => candidate.id === item.id);
      if (row) {
        row.available = false;
        row.archivedAt = addMs(clock.now, -merchantRng.int(5, 40) * DAY);
      }
    };

    // RN-26: un plato archivado deja inactiva su recompensa. Pasa en algunos comercios.
    const rewards: RewardRt[] = seed.rewards.map((reward) => {
      const item = items.find((candidate) => candidate.key === reward.itemKey);
      if (!item)
        throw new Error(
          `${seed.key}: la recompensa apunta a "${reward.itemKey}", que no está en el menú`,
        );
      return {
        id: seedId(`reward:${seed.key}:${reward.itemKey}`),
        key: reward.itemKey,
        stampCost: reward.stampCost,
        active: true,
      };
    });
    if (!isDemoMerchant && rewards.length >= 2 && merchantRng.chance(0.2)) {
      const last = rewards[rewards.length - 1];
      const item = items.find((candidate) => candidate.key === last?.key);
      if (last && item) {
        archive(item);
        last.active = false;
      }
    }
    // Y un plato archivado cualquiera, para que el menú tenga uno fuera de carta.
    if (!isDemoMerchant && merchantRng.chance(0.3)) {
      const candidates = items.filter(
        (item) => !item.signature && !item.archived && !rewardKeys.has(item.key),
      );
      if (candidates.length > 0) archive(merchantRng.pick(candidates));
    }

    seed.rewards.forEach((reward, index) => {
      const rt = rewards[index];
      const item = items.find((candidate) => candidate.key === reward.itemKey);
      if (!rt || !item) return;
      rewardRows.push({
        id: rt.id,
        merchantId: id,
        name: reward.name,
        description: reward.description ?? null,
        stampCost: reward.stampCost,
        menuItemId: item.id,
        active: rt.active,
        createdAt,
      });
    });

    merchants.push({
      seed,
      id,
      ownerId: owner.id,
      memberIds: [owner.id, ...staff.map((person) => person.id)],
      createdAt,
      items,
      rewards,
    });
  }

  return {
    people,
    merchants,
    users,
    merchantRows,
    stampPrograms,
    openingHours,
    members,
    categories,
    items: itemRows,
    rewards: rewardRows,
    images,
  };
}
