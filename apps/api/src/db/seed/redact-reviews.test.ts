import { REDACTION_VERSION } from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import { redactSeedReviews } from './redact-reviews.ts';

describe('redactSeedReviews', () => {
  it('rn42 el seed nace anonimizado: texto tachado, versión vigente y el comercio como excepción', () => {
    const merchantId = 'merchant-1';
    const reviews = [
      {
        id: 'review-1',
        merchantId,
        title: null,
        body: 'Fuimos a Café Martín y me atendió Marcelo, escribime a juan@gmail.com si querés.',
      },
    ] as never;
    const reviewMenuItems = [
      { merchantId, customName: 'Café', comment: 'Llamame al 11-5555-1234' },
    ] as never;
    const reviewReplies = [
      { reviewId: 'review-1', body: 'Gracias, llamanos al 11-4444-9999' },
    ] as never;
    const input = {
      merchants: [{ id: merchantId, name: 'Café Martín' }],
      menuItems: [],
      reviews,
      reviewMenuItems,
      reviewReplies,
    };

    redactSeedReviews(input);

    const [review] = input.reviews as unknown as Record<string, unknown>[];
    expect(review).toMatchObject({ redactionVersion: REDACTION_VERSION, titleRedacted: null });
    expect(review?.bodyRedacted).toContain('Café Martín');
    expect(review?.bodyRedacted).toContain('[email]');
    expect(review?.bodyRedacted).not.toMatch(/Marcelo|gmail/u);
    expect(review?.body).toContain('juan@gmail.com');
    expect(input.reviewMenuItems[0]).toMatchObject({ commentRedacted: 'Llamame al [teléfono]' });
    expect(input.reviewReplies[0]).toMatchObject({
      bodyRedacted: 'Gracias, llamanos al [teléfono]',
      redactionVersion: REDACTION_VERSION,
    });
  });
});
