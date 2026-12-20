import { REDACTION_VERSION } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import {
  merchantTypes,
  reviewMenuItems,
  reviewReplies,
  reviews,
} from '../../src/db/schema/index.ts';
import { createPublicReviewsRepository } from '../../src/modules/reviews/reviews-public.repository.ts';
import { createReviewsAssistantRepository } from '../../src/modules/reviews/reviews-assistant.repository.ts';
import { createReviewsRepository } from '../../src/modules/reviews/reviews.repository.ts';
import { backfillReviewRedaction } from '../../src/modules/reviews/reviews-redaction-backfill.ts';
import { createReviewsRedactionRepository } from '../../src/modules/reviews/reviews-redaction.repository.ts';
import { createMerchant, createUser, createVisit } from '../support/fixtures.ts';

const db = createDb(inject('databaseUrl'));
const logger = { info: vi.fn(), warn: vi.fn() };

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});
afterAll(async () => db.$client.end());

async function legacyReview(merchantName = 'Café Martín') {
  const merchant = await createMerchant(db, { typeSlug: 'cafe', name: merchantName });
  const staff = await createUser(db, { emailVerifiedAt: new Date() });
  const customer = await createUser(db, { emailVerifiedAt: new Date() });
  const visit = await createVisit(db, {
    customerId: customer.id,
    merchantId: merchant.id,
    staffId: staff.id,
    businessDate: '2026-12-03',
  });
  // Una reseña como las que había antes de la migración: sin texto anonimizado y con versión 0.
  const [review] = await db
    .insert(reviews)
    .values({
      visitId: visit.id,
      customerId: customer.id,
      merchantId: merchant.id,
      overall: 5,
      title: 'Llamame al 11-5555-1234',
      body: 'Fuimos a Café Martín y estuvo bárbaro, la atención fue excelente y volvería. Escribime a juan@gmail.com si querés ir.',
      embedding: Array.from({ length: 384 }, () => 0.01),
    })
    .returning();
  if (!review) throw new Error('Falta la reseña');
  await db.insert(reviewMenuItems).values({
    reviewId: review.id,
    merchantId: merchant.id,
    customName: 'Café',
    comment: 'Mi DNI es 35.123.456',
    score: 5,
    recommends: true,
  });
  await db
    .insert(reviewReplies)
    .values({ reviewId: review.id, userId: staff.id, body: 'Llamanos al 11-4444-9999' });
  return { review, merchant };
}

const run = () =>
  backfillReviewRedaction({
    repository: createReviewsRedactionRepository(db),
    loadExceptions: (merchantId) => createReviewsRedactionRepository(db).listExceptions(merchantId),
    logger,
  });

describe('reprocesamiento de la anonimización (RN-42)', () => {
  it('rn42 anonimiza reseñas, platos y respuestas viejos, deja el original y anula el embedding', async () => {
    const { review } = await legacyReview();

    const result = await run();

    expect(result).toMatchObject({ reviews: 1, replies: 1, skipped: 0 });
    const [row] = await db.select().from(reviews).where(eq(reviews.id, review.id));
    expect(row?.redactionVersion).toBe(REDACTION_VERSION);
    expect(row?.titleRedacted).toBe('Llamame al [teléfono]');
    expect(row?.bodyRedacted).toContain('Café Martín');
    expect(row?.bodyRedacted).toContain('[email]');
    expect(row?.bodyRedacted).not.toContain('gmail');
    expect(row?.body).toContain('juan@gmail.com');
    expect(row?.embedding).toBeNull();
    const [item] = await db
      .select()
      .from(reviewMenuItems)
      .where(eq(reviewMenuItems.reviewId, review.id));
    expect(item?.commentRedacted).toBe('Mi DNI es [documento]');
    const [reply] = await db
      .select()
      .from(reviewReplies)
      .where(eq(reviewReplies.reviewId, review.id));
    expect(reply?.bodyRedacted).toBe('Llamanos al [teléfono]');
    expect(reply?.redactionVersion).toBe(REDACTION_VERSION);
  });

  it('rn42 es idempotente: una segunda pasada no encuentra nada pendiente', async () => {
    await legacyReview();
    await run();

    expect(await createReviewsRedactionRepository(db).countPending()).toEqual({
      reviews: 0,
      replies: 0,
    });
    expect(await run()).toMatchObject({ reviews: 0, replies: 0, skipped: 0 });
  });

  it('rn42 subir REDACTION_VERSION vuelve a procesar lo que ya estaba al día', async () => {
    const { review } = await legacyReview();
    await run();
    await db
      .update(reviews)
      .set({ redactionVersion: REDACTION_VERSION - 1 })
      .where(eq(reviews.id, review.id));

    expect(await run()).toMatchObject({ reviews: 1 });
  });

  it('rn42 no pisa una reseña que ya se anonimizó con la versión vigente (la editaron en el medio)', async () => {
    const { review } = await legacyReview();
    const repository = createReviewsRedactionRepository(db);
    await db
      .update(reviews)
      .set({ redactionVersion: REDACTION_VERSION, bodyRedacted: 'texto nuevo ya procesado' })
      .where(eq(reviews.id, review.id));

    const applied = await repository.applyReview({
      id: review.id,
      original: { title: review.title, body: review.body },
      titleRedacted: null,
      bodyRedacted: 'versión vieja que no tiene que pisar',
      items: [],
    });

    expect(applied).toBe(false);
    const [row] = await db.select().from(reviews).where(eq(reviews.id, review.id));
    expect(row?.bodyRedacted).toBe('texto nuevo ya procesado');
  });

  it('rn42 no escribe si el texto cambió desde que se leyó (la editaron en el medio)', async () => {
    const { review } = await legacyReview();
    const repository = createReviewsRedactionRepository(db);
    await db
      .update(reviews)
      .set({
        body: 'Editada por el autor mientras el reprocesamiento ya la había leído. '.repeat(2),
      })
      .where(eq(reviews.id, review.id));

    const applied = await repository.applyReview({
      id: review.id,
      original: { title: review.title, body: review.body },
      titleRedacted: null,
      bodyRedacted: 'calculado con el texto viejo',
      items: [],
    });

    expect(applied).toBe(false);
    const [row] = await db.select().from(reviews).where(eq(reviews.id, review.id));
    expect(row?.bodyRedacted).toBeNull();
    expect(row?.redactionVersion).toBe(0);
  });
});

describe('falla cerrado en cada camino de lectura (RN-42)', () => {
  const vector = Array.from({ length: 384 }, () => 0.01);
  const assistantIds = async () => {
    const { semantic, lexical } = await createReviewsAssistantRepository(
      db,
    ).findPublishedCandidates({
      embedding: vector,
      text: 'bárbaro',
      candidateLimit: 10,
    });
    return [...semantic, ...lexical].map((row) => row.reviewId);
  };

  it('rn42 una reseña sin anonimizar no llega al asistente, a los embeddings ni al público', async () => {
    const { review, merchant } = await legacyReview();
    const reviewsRepository = createReviewsRepository(db);
    await db.update(reviews).set({ embedding: null }).where(eq(reviews.id, review.id));

    expect(await assistantIds()).toEqual([]);
    expect(await reviewsRepository.findReviewEmbeddingSource(review.id)).toBeUndefined();
    expect(await reviewsRepository.listReviewsMissingEmbeddings(10)).toEqual([]);
    expect(
      await createPublicReviewsRepository(db).listPublishedByMerchant(merchant.id, { limit: 10 }),
    ).toEqual([]);

    // Anonimizada, vuelve a aparecer, y el embedding se calcula del texto anonimizado.
    await run();
    expect(await assistantIds()).toContain(review.id);
    const source = await reviewsRepository.findReviewEmbeddingSource(review.id);
    expect(source?.body).toContain('[email]');
    expect(source?.body).not.toContain('gmail');
    expect(await reviewsRepository.listReviewsMissingEmbeddings(10)).toHaveLength(1);
    expect(
      await createPublicReviewsRepository(db).listPublishedByMerchant(merchant.id, { limit: 10 }),
    ).toHaveLength(1);
  });

  it('rn42 una respuesta con versión vieja no se muestra aunque la reseña esté al día', async () => {
    const { review, merchant } = await legacyReview();
    await run();
    await db
      .update(reviewReplies)
      .set({ redactionVersion: 0 })
      .where(eq(reviewReplies.reviewId, review.id));

    const [listed] = await createPublicReviewsRepository(db).listPublishedByMerchant(merchant.id, {
      limit: 10,
    });

    expect(listed?.id).toBe(review.id);
    expect(listed?.reply).toBeNull();
  });
});
