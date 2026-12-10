import { describe, expect, it, vi } from 'vitest';
import type { VisitReviewFlagRepository } from './reviews-visit-flag.repository.ts';
import {
  createVisitReviewFlagService,
  voidedVisitFlagPrefix,
} from './reviews-visit-flag.service.ts';

describe('denuncia automática por una visita anulada', () => {
  function setup() {
    const repository = {
      findReview: vi.fn<VisitReviewFlagRepository['findReview']>(),
      flagReview: vi.fn<VisitReviewFlagRepository['flagReview']>().mockResolvedValue(undefined),
    };
    return {
      repository,
      service: createVisitReviewFlagService(repository),
      now: new Date('2026-12-05T12:00:00.000Z'),
    };
  }

  it('rn25 solo deriva a moderación cuando la visita tiene una reseña que decidir', async () => {
    const { repository, service, now } = setup();
    repository.findReview.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 'review' });
    await service.flagVoidedVisitReview('without-review', 'owner', 'Motivo de prueba', now);
    expect(repository.flagReview).not.toHaveBeenCalled();
    await service.flagVoidedVisitReview('with-review', 'owner', 'Motivo de prueba', now);
    expect(repository.flagReview).toHaveBeenCalledExactlyOnceWith(
      'review',
      'owner',
      `${voidedVisitFlagPrefix}Motivo de prueba`,
      now,
    );
  });

  it('rn25 el motivo lleva el contexto de la anulación y no pasa de 500 caracteres', async () => {
    const { repository, service, now } = setup();
    repository.findReview.mockResolvedValue({ id: 'review' });
    await service.flagVoidedVisitReview('visit', 'owner', 'a'.repeat(500), now);
    const reason = repository.flagReview.mock.calls[0]?.[2] as string;
    // ck_review_flags_reason_length: char_length(reason) <= 500, contando puntos de código.
    expect([...reason].length).toBe(500);
    expect(reason.startsWith(voidedVisitFlagPrefix)).toBe(true);

    // Con caracteres astrales (un emoji vale 1 en PostgreSQL y 2 en string.length):
    // el recorte nunca corta un par de surrogates a la mitad.
    repository.flagReview.mockClear();
    await service.flagVoidedVisitReview('visit', 'owner', '🍕'.repeat(500), now);
    const emojiReason = repository.flagReview.mock.calls[0]?.[2] as string;
    expect([...emojiReason].length).toBe(500);
    expect(emojiReason.isWellFormed()).toBe(true);
  });
});
