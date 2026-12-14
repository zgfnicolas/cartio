import { describe, expect, it, vi } from 'vitest';
import { createReviewsAssistantService } from './reviews-assistant.service.ts';

const queryVector = Array.from({ length: 384 }, (_, index) => index / 384);

describe('createReviewsAssistantService', () => {
  it('busca con un embedding query y entrega solo extractos publicados y acotados', async () => {
    const body = `${'Rico 😀. '.repeat(50)}fin`;
    const repository = {
      findPublishedCandidates: vi.fn().mockResolvedValue([
        {
          reviewId: 'review-id',
          merchantId: 'merchant-id',
          merchantName: 'Café',
          title: 'Buena atención',
          body,
          overall: 5,
          cosineDistance: 0.1,
          customerId: 'private-customer-id',
          authorName: 'Nombre privado',
        },
      ]),
    };
    const embedQuery = vi.fn().mockResolvedValue(queryVector);
    const service = createReviewsAssistantService({ repository, embedQuery });

    const result = await service.search({
      query: 'buena atención',
      merchantId: 'merchant-id',
      limit: 5,
    });

    expect(embedQuery).toHaveBeenCalledWith('buena atención');
    expect(repository.findPublishedCandidates).toHaveBeenCalledWith({
      embedding: queryVector,
      merchantId: 'merchant-id',
      limit: 5,
    });
    expect(result.results[0]).toEqual({
      reviewId: 'review-id',
      merchantId: 'merchant-id',
      merchantName: 'Café',
      title: 'Buena atención',
      excerpt: Array.from(body).slice(0, 300).join(''),
      overall: 5,
    });
    expect(result.results[0]).not.toHaveProperty('customerId');
    expect(result.results[0]).not.toHaveProperty('authorName');
  });

  it('devuelve una lista vacía si no hay reseñas visibles con embedding', async () => {
    const repository = { findPublishedCandidates: vi.fn().mockResolvedValue([]) };
    const service = createReviewsAssistantService({
      repository,
      embedQuery: vi.fn().mockResolvedValue(queryVector),
    });

    await expect(service.search({ query: 'sin resultados', limit: 3 })).resolves.toEqual({
      results: [],
    });
  });
});
