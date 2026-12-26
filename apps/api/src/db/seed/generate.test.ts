import { beforeAll, describe, expect, it } from 'vitest';
import { businessDateAt } from '../../lib/business-date.ts';
import { isImagePath } from '../../lib/storage/storage.ts';
import {
  DEMO_MERCHANT_A,
  DEMO_MERCHANT_B,
  DEMO_VENUE,
  merchants as merchantCatalog,
} from './catalog/merchants.ts';
import { DEMO_CUSTOMER, DEMO_OWNER, DEMO_STAFF } from './catalog/people.ts';
import { DAY } from './clock.ts';
import { BUSINESS_TZ, generateSeed, type SeedData } from './generate.ts';
import { seedId } from './ids.ts';

// Reloj controlado: el seed no lee la hora, la recibe (RN-40).
const NOW = new Date('2026-12-13T15:00:00-03:00');
const hashes = { demo: 'hash-demo', admin: 'hash-admin' };

let data: SeedData;
beforeAll(() => {
  data = generateSeed({ now: NOW, passwordHashes: hashes });
});

const id = {
  ana: seedId(`user:${DEMO_CUSTOMER}`),
  bruno: seedId(`user:${DEMO_STAFF}`),
  carla: seedId(`user:${DEMO_OWNER}`),
  merchantA: seedId(`merchant:${DEMO_MERCHANT_A}`),
  merchantB: seedId(`merchant:${DEMO_MERCHANT_B}`),
};

const metersBetween = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
};

describe('generateSeed: volumen', () => {
  it('carga 30 comercios, 6 de cada tipo, y 42 personas', () => {
    expect(data.merchantRows).toHaveLength(30);
    for (const type of ['restaurant', 'cafe', 'ice_cream_shop', 'fast_food', 'bakery']) {
      expect(data.merchantRows.filter((merchant) => merchant.typeSlug === type)).toHaveLength(6);
    }
    expect(data.users).toHaveLength(42);
    expect(data.users.filter((user) => user.role === 'admin')).toHaveLength(1);
  });

  it('tiene unas 300 reseñas publicadas y cada comercio con menú, horario y programa de sellos', () => {
    const published = data.reviews.filter(
      (review) => review.status === 'published' && !review.deletedAt,
    );
    expect(published.length).toBeGreaterThanOrEqual(250);
    expect(published.length).toBeLessThanOrEqual(450);
    for (const merchant of data.merchantRows) {
      expect(data.menuItems.some((item) => item.merchantId === merchant.id)).toBe(true);
      expect(data.openingHours.some((hours) => hours.merchantId === merchant.id)).toBe(true); // RN-20
      expect(data.stampPrograms.some((program) => program.merchantId === merchant.id)).toBe(true); // RN-20
    }
  });
});

describe('generateSeed: menús', () => {
  it('todo plato del seed tiene descripción (#370)', () => {
    const missing = data.menuItems.filter((item) => !item.description?.trim());
    expect(missing.map((item) => item.name)).toEqual([]);
  });
});

describe('generateSeed: determinismo', () => {
  it('con la misma entrada da exactamente las mismas filas', () => {
    const again = generateSeed({ now: NOW, passwordHashes: hashes });
    expect(JSON.stringify(again.visits)).toBe(JSON.stringify(data.visits));
    expect(JSON.stringify(again.reviews)).toBe(JSON.stringify(data.reviews));
  });

  it('en otro momento los ids son los mismos y las fechas se corren con él', () => {
    const later = generateSeed({ now: new Date(NOW.getTime() + 3 * DAY), passwordHashes: hashes });
    expect(later.merchantRows.map((row) => row.id)).toEqual(data.merchantRows.map((row) => row.id));
    expect(later.users.map((row) => row.id)).toEqual(data.users.map((row) => row.id));
    const newest = (rows: SeedData['visits']) =>
      Math.max(...rows.map((visit) => (visit.createdAt as Date).getTime()));
    expect(newest(later.visits)).toBeGreaterThan(newest(data.visits));
  });

  it('el admin usa su propia contraseña y las demás cuentas, la de demo', () => {
    const admin = data.users.find((user) => user.role === 'admin');
    expect(admin?.passwordHash).toBe(hashes.admin);
    expect(
      data.users
        .filter((user) => user.role === 'customer')
        .every((user) => user.passwordHash === hashes.demo),
    ).toBe(true);
  });

  it('todos los emails usan el dominio reservado .invalid y están en minúscula', () => {
    for (const user of data.users) {
      expect(user.email).toMatch(/^[a-z0-9.]+@cartio-demo\.invalid$/);
    }
  });
});

describe('generateSeed: visitas y sellos', () => {
  it('rn02 y rn40: una visita por cliente, comercio y día de negocio de Argentina', () => {
    const keys = data.visits.map(
      (visit) => `${visit.customerId}|${visit.merchantId}|${visit.businessDate}`,
    );
    expect(new Set(keys).size).toBe(keys.length);
    for (const visit of data.visits) {
      expect(visit.businessDate).toBe(businessDateAt(visit.createdAt as Date, BUSINESS_TZ));
    }
  });

  it('rn08: quien valida es del comercio y nunca el cliente; ningún miembro es cliente en su comercio', () => {
    const members = new Set(data.members.map((member) => `${member.userId}|${member.merchantId}`));
    for (const visit of data.visits) {
      expect(visit.staffId).not.toBe(visit.customerId);
      expect(members.has(`${visit.staffId}|${visit.merchantId}`)).toBe(true);
      expect(members.has(`${visit.customerId}|${visit.merchantId}`)).toBe(false);
    }
  });

  it('rn01 y rn05: un sello por visita, del mismo cliente y comercio', () => {
    expect(data.stamps).toHaveLength(data.visits.length);
    const visits = new Map(data.visits.map((visit) => [visit.id, visit]));
    for (const stamp of data.stamps) {
      const visit = visits.get(stamp.visitId);
      expect(visit?.customerId).toBe(stamp.customerId);
      expect(visit?.merchantId).toBe(stamp.merchantId);
    }
    expect(new Set(data.stamps.map((stamp) => stamp.visitId)).size).toBe(data.stamps.length);
  });

  it('rn06: el sello vence según el programa del comercio', () => {
    const days = new Map(
      data.stampPrograms.map((program) => [program.merchantId, program.expirationDays]),
    );
    for (const stamp of data.stamps) {
      const lifetime = stamp.expiresAt.getTime() - (stamp.createdAt as Date).getTime();
      const programDays = days.get(stamp.merchantId);
      expect(programDays, 'el comercio tiene programa de sellos').toBeDefined();
      expect(lifetime).toBe((programDays ?? 0) * DAY);
    }
    // Hay sellos ya vencidos: la regla de vencimiento tiene casos reales que probar.
    expect(data.stamps.some((stamp) => stamp.expiresAt <= NOW)).toBe(true);
  });

  it('rn03: cada visita usó un token que vence a los 60 segundos o antes', () => {
    expect(new Set(data.qrTokens.map((token) => token.jti)).size).toBe(data.visits.length);
    for (const token of data.qrTokens) {
      expect(token.expiresAt.getTime() - (token.issuedAt as Date).getTime()).toBeLessThanOrEqual(
        60_000,
      );
      // Se usó una vez, entre que se emitió y que venció.
      expect(token.usedAt).toBeInstanceOf(Date);
      expect(token.usedBy).toEqual(expect.any(String));
      expect((token.usedAt as Date).getTime()).toBeGreaterThanOrEqual(
        (token.issuedAt as Date).getTime(),
      );
      expect((token.usedAt as Date).getTime()).toBeLessThanOrEqual(token.expiresAt.getTime());
    }
  });

  it('rn25: una visita anulada la anula el dueño dentro de las 24 h y su sello queda anulado', () => {
    const voided = data.visits.filter((visit) => visit.voided);
    expect(voided.length).toBeGreaterThanOrEqual(3);
    const owners = new Map(
      data.members.filter((m) => m.role === 'owner').map((m) => [m.merchantId, m.userId]),
    );
    for (const visit of voided) {
      expect(visit.voidedBy).toBe(owners.get(visit.merchantId));
      const elapsed = (visit.voidedAt as Date).getTime() - (visit.createdAt as Date).getTime();
      expect(elapsed).toBeLessThanOrEqual(DAY);
      expect(data.stamps.find((stamp) => stamp.visitId === visit.id)?.voidedAt).toEqual(
        visit.voidedAt,
      );
    }
  });
});

describe('generateSeed: canjes', () => {
  it('rn09: un canje entregado consume tantos sellos como cuesta; los demás, ninguno', () => {
    for (const redemption of data.redemptions) {
      const consumed = data.stamps.filter((stamp) => stamp.redemptionId === redemption.id);
      expect(consumed).toHaveLength(redemption.status === 'delivered' ? redemption.stampCost : 0);
    }
  });

  it('rn09: se consumen los sellos que vencen primero', () => {
    const delivered = data.redemptions.filter((r) => r.status === 'delivered');
    expect(delivered.length).toBeGreaterThan(0);
    for (const redemption of delivered) {
      const sameWallet = data.stamps.filter(
        (stamp) =>
          stamp.customerId === redemption.customerId &&
          stamp.merchantId === redemption.merchantId &&
          !stamp.voidedAt &&
          (stamp.createdAt as Date) <= (redemption.createdAt as Date) &&
          stamp.expiresAt > (redemption.createdAt as Date),
      );
      const consumedMax = Math.max(
        ...sameWallet
          .filter((s) => s.redemptionId === redemption.id)
          .map((s) => s.expiresAt.getTime()),
      );
      expect(Number.isFinite(consumedMax), 'el canje consumió sellos').toBe(true);
      const leftover = sameWallet.filter(
        (s) => !s.redemptionId || s.redemptionId !== redemption.id,
      );
      // Un sello que sobró y todavía existía con el canje no puede vencer antes que uno consumido.
      for (const stamp of leftover.filter((s) => s.redemptionId === null)) {
        expect(stamp.expiresAt.getTime()).toBeGreaterThanOrEqual(consumedMax);
      }
    }
  });

  it('rn07: ningún canje queda pendiente y la entrega la hace otra persona del comercio', () => {
    expect(data.redemptions.some((redemption) => redemption.status === 'pending')).toBe(false);
    const delivered = data.redemptions.filter((r) => r.status === 'delivered');
    expect(delivered.length).toBeGreaterThan(0);
    for (const redemption of delivered) {
      expect(redemption.deliveredBy).not.toBe(redemption.customerId);
      expect(redemption.code).toMatch(/^[0-9]{6}$/);
    }
  });

  it('rn26: una recompensa activa no apunta a un plato archivado', () => {
    const archived = new Set(
      data.menuItems.filter((item) => item.archivedAt).map((item) => item.id),
    );
    for (const reward of data.rewards.filter((r) => r.active)) {
      expect(archived.has(reward.menuItemId)).toBe(false);
    }
  });
});

describe('generateSeed: reseñas', () => {
  it('rn10, rn11 y rn12: una reseña por visita, con un plato, escrita dentro de los 7 días', () => {
    expect(new Set(data.reviews.map((review) => review.visitId)).size).toBe(data.reviews.length);
    const visits = new Map(data.visits.map((visit) => [visit.id, visit]));
    for (const review of data.reviews) {
      const visit = visits.get(review.visitId);
      expect(visit?.customerId).toBe(review.customerId);
      expect(visit?.merchantId).toBe(review.merchantId);
      const elapsed = (review.createdAt as Date).getTime() - (visit?.createdAt as Date).getTime();
      expect(elapsed).toBeGreaterThan(0);
      expect(elapsed).toBeLessThanOrEqual(7 * DAY);
      expect(data.reviewMenuItems.some((item) => item.reviewId === review.id)).toBe(true);
      expect(review.body.length).toBeGreaterThanOrEqual(80);
      expect(review.body.length).toBeLessThanOrEqual(2000);
    }
  });

  it('rn13: la edición cae dentro de las 48 h', () => {
    const edited = data.reviews.filter((r) => r.editedAt);
    expect(edited.length).toBeGreaterThan(0);
    for (const review of edited) {
      const elapsed = (review.editedAt as Date).getTime() - (review.createdAt as Date).getTime();
      expect(elapsed).toBeLessThanOrEqual(48 * 3_600_000);
    }
  });

  it('rn17: hasta 3 fotos por reseña, con rutas que la API puede convertir en URL', () => {
    const perReview = new Map<string, number>();
    for (const photo of data.reviewPhotos) {
      perReview.set(photo.reviewId, (perReview.get(photo.reviewId) ?? 0) + 1);
      expect(isImagePath(photo.url)).toBe(true);
    }
    expect(Math.max(...perReview.values())).toBeLessThanOrEqual(3);
  });

  it('rn18: responde el dueño del comercio, y solo en reseñas publicadas', () => {
    const owners = new Map(
      data.members.filter((m) => m.role === 'owner').map((m) => [m.merchantId, m.userId]),
    );
    const reviews = new Map(data.reviews.map((review) => [review.id, review]));
    expect(data.reviewReplies.length).toBeGreaterThan(20);
    for (const reply of data.reviewReplies) {
      const review = reviews.get(reply.reviewId);
      expect(reply.userId).toBe(owners.get(review?.merchantId ?? ''));
      expect(review?.status).toBe('published');
      expect(review?.deletedAt).toBeUndefined();
    }
  });

  it('rn16 y rn25: una denuncia aceptada oculta la reseña; la de una visita anulada nace abierta', () => {
    const reviews = new Map(data.reviews.map((review) => [review.id, review]));
    const accepted = data.reviewFlags.filter((f) => f.status === 'accepted');
    const open = data.reviewFlags.filter((f) => f.status === 'open');
    expect(accepted.length).toBeGreaterThan(0);
    expect(open.length).toBeGreaterThan(0);
    for (const flag of accepted) expect(reviews.get(flag.reviewId)?.status).toBe('hidden');
    for (const flag of open) expect(flag.resolvedAt).toBeUndefined();
    const voidedVisits = new Set(data.visits.filter((v) => v.voided).map((v) => v.id));
    const voidedReviews = data.reviews.filter((review) => voidedVisits.has(review.visitId));
    expect(voidedReviews.length).toBeGreaterThanOrEqual(1);
    for (const review of voidedReviews) {
      expect(
        data.reviewFlags.some((flag) => flag.reviewId === review.id && flag.status === 'open'),
      ).toBe(true);
    }
  });

  it('rn14: el puntaje de cada comercio y de cada plato es la suma de sus reseñas publicadas', () => {
    const live = new Map(
      data.reviews.filter((r) => r.status === 'published' && !r.deletedAt).map((r) => [r.id, r]),
    );
    for (const merchant of data.merchantRows) {
      const mine = [...live.values()].filter((review) => review.merchantId === merchant.id);
      expect(merchant.reviewCount).toBe(mine.length);
      expect(merchant.scoreSum).toBe(mine.reduce((sum, review) => sum + review.overall, 0));
    }
    for (const item of data.menuItems) {
      const mine = data.reviewMenuItems.filter(
        (entry) => entry.menuItemId === item.id && live.has(entry.reviewId),
      );
      expect(item.reviewCount).toBe(mine.length);
      expect(item.scoreSum).toBe(mine.reduce((sum, entry) => sum + entry.score, 0));
    }
  });
});

describe('generateSeed: guion de la demo', () => {
  it('Ana tiene 9 sellos vigentes en el comercio A y le falta uno para el café de regalo', () => {
    const balance = data.stamps.filter(
      (stamp) =>
        stamp.customerId === id.ana &&
        stamp.merchantId === id.merchantA &&
        !stamp.redemptionId &&
        !stamp.voidedAt &&
        stamp.expiresAt > NOW,
    );
    expect(balance).toHaveLength(9);
    const reward = data.rewards.find((r) => r.merchantId === id.merchantA && r.stampCost === 10);
    expect(reward?.name).toBe('Café de regalo');
  });

  it('rn02: Ana no tiene ninguna visita hoy', () => {
    const today = businessDateAt(NOW, BUSINESS_TZ);
    expect(
      data.visits.filter((v) => v.customerId === id.ana && v.businessDate === today),
    ).toHaveLength(0);
  });

  it('Bruno es empleado de A y B, y Carla es la dueña de A', () => {
    const has = (userId: string, merchantId: string, role: 'owner' | 'staff') =>
      data.members.some(
        (m) => m.userId === userId && m.merchantId === merchantId && m.role === role,
      );
    expect(has(id.bruno, id.merchantA, 'staff')).toBe(true);
    expect(has(id.bruno, id.merchantB, 'staff')).toBe(true);
    expect(has(id.carla, id.merchantA, 'owner')).toBe(true);
  });

  it('rn04: los comercios A y B están a menos de 150 m del lugar de la demo', () => {
    for (const key of [DEMO_MERCHANT_A, DEMO_MERCHANT_B]) {
      const merchant = merchantCatalog.find((m) => m.key === key);
      expect(merchant && metersBetween(DEMO_VENUE, merchant.location)).toBeLessThan(150);
    }
  });

  it('A y B abren las 24 h los 7 días', () => {
    for (const merchantId of [id.merchantA, id.merchantB]) {
      const slots = data.openingHours.filter((hours) => hours.merchantId === merchantId);
      expect(slots).toHaveLength(7);
      expect(slots.every((hours) => hours.opensAt === '00:00' && hours.closesAt === '00:00')).toBe(
        true,
      );
    }
  });

  it('rn14: al menos 2 comercios son "Nuevo" y solo lo son los recién sumados', () => {
    const fresh = data.merchantRows.filter((merchant) => (merchant.reviewCount ?? 0) < 3);
    expect(fresh.length).toBeGreaterThanOrEqual(2);
    for (const merchant of fresh) {
      const age = NOW.getTime() - (merchant.createdAt as Date).getTime();
      expect(age).toBeLessThan(30 * DAY);
    }
  });

  it('hay al menos 3 cafeterías con 4 estrellas o más, para el filtro del guion', () => {
    const good = data.merchantRows.filter(
      (m) =>
        m.typeSlug === 'cafe' &&
        (m.reviewCount ?? 0) >= 3 &&
        (m.scoreSum ?? 0) / (m.reviewCount ?? 1) >= 4,
    );
    expect(good.length).toBeGreaterThanOrEqual(3);
  });

  it('el comercio A tiene reseñas con fotos y el asado del B está muy reseñado', () => {
    const withPhotos = new Set(
      data.reviewPhotos
        .map((photo) => data.reviews.find((review) => review.id === photo.reviewId))
        .filter((review) => review?.merchantId === id.merchantA)
        .map((review) => review?.id),
    );
    expect(withPhotos.size).toBeGreaterThanOrEqual(3);
    const asado = seedId(`item:${DEMO_MERCHANT_B}:asado-de-tira`);
    const reviewsOfAsado = data.reviewMenuItems.filter((entry) => entry.menuItemId === asado);
    expect(reviewsOfAsado.length).toBeGreaterThanOrEqual(8);
  });
});

describe('generateSeed: imágenes', () => {
  it('toda ruta guardada en la base es una ruta de imagen válida y no se repite', () => {
    const paths = [
      ...data.users.map((user) => user.photoUrl),
      ...data.merchantRows.flatMap((merchant) => [merchant.logoUrl, merchant.coverUrl]),
      ...data.menuItems.map((item) => item.photoUrl),
      ...data.reviewPhotos.map((photo) => photo.url),
    ].filter((path): path is string => typeof path === 'string');
    expect(paths.length).toBeGreaterThan(300);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) expect(isImagePath(path)).toBe(true);
  });

  it('el manifiesto de imágenes cubre exactamente las rutas guardadas', () => {
    const manifest = new Set(data.images.map((image) => image.path));
    const stored = [
      ...data.users.map((user) => user.photoUrl),
      ...data.merchantRows.flatMap((merchant) => [merchant.logoUrl, merchant.coverUrl]),
      ...data.menuItems.map((item) => item.photoUrl),
      ...data.reviewPhotos.map((photo) => photo.url),
    ].filter((path): path is string => typeof path === 'string');
    expect(manifest.size).toBe(stored.length);
    for (const path of stored) expect(manifest.has(path)).toBe(true);
  });

  it('cerca de 70 % de las personas tiene foto de perfil', () => {
    const withPhoto = data.users.filter((user) => user.photoUrl).length;
    expect(withPhoto / data.users.length).toBeGreaterThan(0.6);
    expect(withPhoto / data.users.length).toBeLessThan(0.85);
  });
});

describe('generateSeed: a cualquier hora', () => {
  // De madrugada las visitas "de hoy" caen en el día de negocio anterior (RN-40): el guion tiene
  // que seguir cumpliéndose igual.
  it.each([0, 1, 3, 6, 9, 12, 15, 18, 21, 23])(
    'a las %i h de Argentina cumple el guion',
    (hour) => {
      const now = new Date(Date.UTC(2026, 11, 14, hour + 3, 20));
      const run = generateSeed({ now, passwordHashes: hashes });
      const today = businessDateAt(now, BUSINESS_TZ);
      expect(
        run.visits.filter((v) => v.customerId === id.ana && v.businessDate === today),
      ).toHaveLength(0);
      const balance = run.stamps.filter(
        (s) =>
          s.customerId === id.ana &&
          s.merchantId === id.merchantA &&
          !s.redemptionId &&
          !s.voidedAt &&
          s.expiresAt > now,
      );
      expect(balance).toHaveLength(9);
      const keys = run.visits.map((v) => `${v.customerId}|${v.merchantId}|${v.businessDate}`);
      expect(new Set(keys).size).toBe(keys.length);
      expect(run.visits.every((v) => (v.createdAt as Date) <= now)).toBe(true);
      expect(run.reviews.every((r) => (r.createdAt as Date) < now)).toBe(true);
    },
  );
});

describe('generateSeed: el guion no depende de la fecha de la corrida', () => {
  // Las reseñas cambian con la fecha (cada visita tiene su día). Lo que pide el guion no puede
  // depender de la suerte: se comprueba en fechas y horas repartidas a lo largo de un año.
  const asado = seedId(`item:${DEMO_MERCHANT_B}:asado-de-tira`);
  const days = Array.from({ length: 14 }, (_, index) => index * 26);

  it.each(days)('%i días después de la fecha base', (offset) => {
    const now = new Date(NOW.getTime() + offset * DAY + (offset % 24) * 3_600_000);
    const run = generateSeed({ now, passwordHashes: hashes });
    const live = new Set(
      run.reviews.filter((r) => r.status === 'published' && !r.deletedAt).map((r) => r.id),
    );
    const asadoReviews = new Set(
      run.reviewMenuItems
        .filter((e) => e.menuItemId === asado && live.has(e.reviewId))
        .map((e) => e.reviewId),
    );
    expect(asadoReviews.size).toBeGreaterThanOrEqual(8);
    const photosA = new Set(
      run.reviewPhotos
        .filter((p) => live.has(p.reviewId))
        .filter((p) => run.reviews.find((r) => r.id === p.reviewId)?.merchantId === id.merchantA)
        .map((p) => p.reviewId),
    );
    expect(photosA.size).toBeGreaterThanOrEqual(3);
    const fresh = run.merchantRows.filter((m) => (m.reviewCount ?? 0) < 3);
    expect(fresh.length).toBeGreaterThanOrEqual(2);
    for (const merchant of fresh) {
      expect(now.getTime() - (merchant.createdAt as Date).getTime()).toBeLessThan(30 * DAY);
    }
    const goodCafes = run.merchantRows.filter(
      (m) =>
        m.typeSlug === 'cafe' &&
        (m.reviewCount ?? 0) >= 3 &&
        (m.scoreSum ?? 0) / (m.reviewCount ?? 1) >= 4,
    );
    expect(goodCafes.length).toBeGreaterThanOrEqual(3);
  });
});
