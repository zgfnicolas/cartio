import { describe, expect, it, vi } from 'vitest';
import type {
  ReviewRepliesRepository,
  ReviewReplyRecord,
  ReviewReplyTarget,
  ReviewReplyTransaction,
} from './reviews-replies.repository.ts';
import { ReviewReplyError, createReviewRepliesService } from './reviews-replies.service.ts';

const ownerId = '11111111-1111-4111-8111-111111111111';
const reviewId = '22222222-2222-4222-8222-222222222222';
const merchantId = '33333333-3333-4333-8333-333333333333';
const createdAt = new Date('2026-12-08T15:00:00.000Z');
const editedAt = new Date('2026-12-20T18:30:00.000Z');

type SetupOptions = {
  activeUser?: boolean;
  review?: ReviewReplyTarget | undefined;
  merchantActive?: boolean;
  role?: 'owner' | 'staff' | undefined;
  reply?: ReviewReplyRecord | undefined;
  now?: Date;
};

function setup(options: SetupOptions = {}) {
  let currentTime = options.now ?? createdAt;
  let storedReply = options.reply;
  const review: ReviewReplyTarget | undefined =
    'review' in options
      ? options.review
      : { id: reviewId, merchantId, status: 'published', deletedAt: null };

  const updateReply = vi
    .fn<ReviewReplyTransaction['updateReply']>()
    .mockImplementation(({ body, editedAt: time }) => {
      if (!storedReply) return Promise.resolve(undefined);
      storedReply = { ...storedReply, body, editedAt: time };
      return Promise.resolve(storedReply);
    });

  const tx: ReviewReplyTransaction = {
    hasActiveVerifiedUser: vi
      .fn<ReviewReplyTransaction['hasActiveVerifiedUser']>()
      .mockResolvedValue(options.activeUser ?? true),
    lockReviewTarget: vi.fn<ReviewReplyTransaction['lockReviewTarget']>().mockResolvedValue(review),
    lockActiveMerchant: vi
      .fn<ReviewReplyTransaction['lockActiveMerchant']>()
      .mockResolvedValue(options.merchantActive ?? true),
    findMembershipRole: vi
      .fn<ReviewReplyTransaction['findMembershipRole']>()
      .mockResolvedValue('role' in options ? options.role : 'owner'),
    findReply: vi
      .fn<ReviewReplyTransaction['findReply']>()
      .mockImplementation(() => Promise.resolve(storedReply)),
    insertReply: vi
      .fn<ReviewReplyTransaction['insertReply']>()
      .mockImplementation(({ reviewId: id, body, createdAt: time }) => {
        storedReply = { reviewId: id, body, createdAt: time, editedAt: null };
        return Promise.resolve(storedReply);
      }),
    updateReply,
    deleteReply: vi.fn<ReviewReplyTransaction['deleteReply']>().mockImplementation(() => {
      if (!storedReply) return Promise.resolve(false);
      storedReply = undefined;
      return Promise.resolve(true);
    }),
  };

  const repository: ReviewRepliesRepository = {
    transaction: (operation) => operation(tx),
  };

  const service = createReviewRepliesService({
    repository,
    now: () => currentTime,
  });

  return {
    service,
    tx,
    updateReply,
    setNow: (next: Date) => {
      currentTime = next;
    },
  };
}

const expectCode = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ constructor: ReviewReplyError, code });

describe('respuestas del dueño', () => {
  it('rn18 permite al dueño responder una reseña publicada, editarla sin plazo, borrarla y volver a responder', async () => {
    const { service, setNow } = setup();

    const created = await service.createReply(ownerId, reviewId, { body: 'Gracias por venir' });
    expect(created).toEqual({
      reviewId,
      body: 'Gracias por venir',
      createdAt: createdAt.toISOString(),
      editedAt: null,
    });

    setNow(editedAt);
    const updated = await service.updateReply(ownerId, reviewId, {
      body: 'Gracias por venir, te esperamos pronto',
    });
    expect(updated).toEqual({
      reviewId,
      body: 'Gracias por venir, te esperamos pronto',
      createdAt: createdAt.toISOString(),
      editedAt: editedAt.toISOString(),
    });

    await expect(service.deleteReply(ownerId, reviewId)).resolves.toBeUndefined();

    const recreatedAt = new Date('2026-12-21T10:00:00.000Z');
    setNow(recreatedAt);
    await expect(
      service.createReply(ownerId, reviewId, { body: 'Volvemos a responder' }),
    ).resolves.toEqual({
      reviewId,
      body: 'Volvemos a responder',
      createdAt: recreatedAt.toISOString(),
      editedAt: null,
    });
  });

  it('rn18 rechaza con forbidden cuando responde, edita o borra un empleado', async () => {
    const { service } = setup({
      role: 'staff',
      reply: { reviewId, body: 'Respuesta previa', createdAt, editedAt: null },
    });

    await expectCode(service.createReply(ownerId, reviewId, { body: 'Hola' }), 'forbidden');
    await expectCode(service.updateReply(ownerId, reviewId, { body: 'Hola' }), 'forbidden');
    await expectCode(service.deleteReply(ownerId, reviewId), 'forbidden');
  });

  it('rn24 y anti-enumeración devuelven review_not_found para reseña ajena, inexistente, borrada o comercio desactivado', async () => {
    for (const ctx of [
      setup({ review: undefined }),
      setup({
        review: { id: reviewId, merchantId, status: 'published', deletedAt: createdAt },
      }),
      setup({ merchantActive: false }),
      setup({ role: undefined }),
    ]) {
      await expectCode(
        ctx.service.createReply(ownerId, reviewId, { body: 'Hola' }),
        'review_not_found',
      );
      await expectCode(
        ctx.service.updateReply(ownerId, reviewId, { body: 'Hola' }),
        'review_not_found',
      );
      await expectCode(ctx.service.deleteReply(ownerId, reviewId), 'review_not_found');
    }
  });

  it('rn18 rechaza una segunda respuesta si ya existe una', async () => {
    const { service } = setup({
      reply: { reviewId, body: 'Ya respondida', createdAt, editedAt: null },
    });

    await expectCode(
      service.createReply(ownerId, reviewId, { body: 'Segunda respuesta' }),
      'review_reply_already_exists',
    );
  });

  it('rn18 rechaza crear o editar sobre una reseña oculta pero deja borrar la respuesta', async () => {
    const { service } = setup({
      review: { id: reviewId, merchantId, status: 'hidden', deletedAt: null },
      reply: { reviewId, body: 'Respuesta previa', createdAt, editedAt: null },
    });

    await expectCode(
      service.createReply(ownerId, reviewId, { body: 'Hola' }),
      'review_not_published',
    );
    await expectCode(
      service.updateReply(ownerId, reviewId, { body: 'Editada' }),
      'review_not_published',
    );
    await expect(service.deleteReply(ownerId, reviewId)).resolves.toBeUndefined();
  });

  it('devuelve reply_not_found al editar o borrar sin respuesta previa', async () => {
    const { service } = setup();

    await expectCode(service.updateReply(ownerId, reviewId, { body: 'Hola' }), 'reply_not_found');
    await expectCode(service.deleteReply(ownerId, reviewId), 'reply_not_found');
  });

  it('rn22 y rn23 rechazan con unauthenticated si el usuario perdió vigencia o verificación', async () => {
    const { service } = setup({ activeUser: false });

    await expectCode(service.createReply(ownerId, reviewId, { body: 'Hola' }), 'unauthenticated');
    await expectCode(service.updateReply(ownerId, reviewId, { body: 'Hola' }), 'unauthenticated');
    await expectCode(service.deleteReply(ownerId, reviewId), 'unauthenticated');
  });

  it('rn20 actualiza userId al dueño vigente al editar', async () => {
    const newOwnerId = '99999999-9999-4999-8999-999999999999';
    const { service, updateReply } = setup({
      reply: { reviewId, body: 'Inicial', createdAt, editedAt: null },
      now: editedAt,
    });

    await service.updateReply(newOwnerId, reviewId, { body: 'Actualizada' });
    expect(updateReply).toHaveBeenCalledWith({
      reviewId,
      userId: newOwnerId,
      body: 'Actualizada',
      editedAt,
    });
  });
});
