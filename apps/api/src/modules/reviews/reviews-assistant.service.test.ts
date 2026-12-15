import { describe, expect, it, vi } from 'vitest';
import { createReviewsAssistantService } from './reviews-assistant.service.ts';

const queryVector = Array.from({ length: 384 }, (_, index) => index / 384);

describe('createReviewsAssistantService', () => {
  it('busca con un embedding query y entrega solo extractos publicados y acotados', async () => {
    const body = `${'Rico 😀. '.repeat(50)}fin`;
    const repository = {
      findPublishedCandidates: vi.fn().mockResolvedValue({
        lexical: [],
        semantic: [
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
        ],
      }),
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
      text: 'buena atención',
      merchantId: 'merchant-id',
      candidateLimit: 10,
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

  it('rn30 descarta lo que solo se parece por significado por debajo del mínimo y suma lo que coincide por palabras', async () => {
    const review = (reviewId: string, cosineDistance: number | null) => ({
      reviewId,
      merchantId: 'merchant-id',
      merchantName: 'Café',
      title: reviewId,
      body: 'x',
      overall: 4,
      cosineDistance,
    });
    const repository = {
      findPublishedCandidates: vi.fn().mockResolvedValue({
        semantic: [review('lejana', 0.3), review('cercana', 0.05)],
        lexical: [review('con-palabra', null)],
      }),
    };
    const service = createReviewsAssistantService({
      repository,
      embedQuery: vi.fn().mockResolvedValue(queryVector),
    });

    const result = await service.search({ query: 'asado', limit: 5 });

    expect(result.results.map(({ reviewId }) => reviewId).toSorted()).toEqual([
      'cercana',
      'con-palabra',
    ]);
  });

  it('una consulta solo con símbolos busca solo por significado, sin texto', async () => {
    const repository = {
      findPublishedCandidates: vi.fn().mockResolvedValue({ semantic: [], lexical: [] }),
    };
    const service = createReviewsAssistantService({
      repository,
      embedQuery: vi.fn().mockResolvedValue(queryVector),
    });

    await service.search({ query: '¿?', limit: 3 });

    expect(repository.findPublishedCandidates).toHaveBeenCalledWith(
      expect.objectContaining({ text: '' }),
    );
  });

  it('recorta al límite pedido cuando hay más reseñas relevantes', async () => {
    const lexical = ['a', 'b', 'c', 'd'].map((reviewId) => ({
      reviewId,
      merchantId: 'merchant-id',
      merchantName: 'Café',
      title: reviewId,
      body: 'x',
      overall: 4,
      cosineDistance: null,
    }));
    const repository = {
      findPublishedCandidates: vi.fn().mockResolvedValue({ semantic: [], lexical }),
    };
    const service = createReviewsAssistantService({
      repository,
      embedQuery: vi.fn().mockResolvedValue(queryVector),
    });

    const { results } = await service.search({ query: 'asado', limit: 2 });

    expect(results.map(({ reviewId }) => reviewId)).toEqual(['a', 'b']);
  });

  it('devuelve una lista vacía si no hay reseñas visibles con embedding', async () => {
    const repository = {
      findPublishedCandidates: vi.fn().mockResolvedValue({ semantic: [], lexical: [] }),
    };
    const service = createReviewsAssistantService({
      repository,
      embedQuery: vi.fn().mockResolvedValue(queryVector),
    });

    await expect(service.search({ query: 'sin resultados', limit: 3 })).resolves.toEqual({
      results: [],
    });
  });
});
