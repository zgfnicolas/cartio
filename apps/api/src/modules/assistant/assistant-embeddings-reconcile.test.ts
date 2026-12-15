import { describe, expect, it, vi } from 'vitest';

import { createEmbeddingTaskQueue } from './assistant-embeddings.ts';
import {
  reconcileMissingEmbeddings,
  type ReconcileEntity,
} from './assistant-embeddings-reconcile.ts';

function fakeEntity(
  entity: ReconcileEntity['entity'],
  allIds: string[],
  enqueue: (id: string) => boolean = () => true,
) {
  const listMissingIds = vi.fn((limit: number, afterId?: string) =>
    Promise.resolve(allIds.filter((id) => afterId === undefined || id > afterId).slice(0, limit)),
  );
  return { entity, listMissingIds, enqueue: vi.fn(enqueue) } satisfies ReconcileEntity;
}

const setup = () => ({
  queue: { whenIdle: vi.fn(() => Promise.resolve()) },
  logger: { info: vi.fn() },
});

describe('reconcileMissingEmbeddings', () => {
  it('recorre las tandas por keyset y encola cada id una sola vez (#266)', async () => {
    const { queue, logger } = setup();
    const items = fakeEntity('menu_item', ['a', 'b', 'c', 'd', 'e']);
    const reviews = fakeEntity('review', ['x', 'y']);

    const result = await reconcileMissingEmbeddings({
      queue,
      entities: [items, reviews],
      logger,
      signal: new AbortController().signal,
      batchSize: 2,
    });

    expect(items.enqueue.mock.calls.map(([id]) => id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(items.listMissingIds.mock.calls.map(([, afterId]) => afterId)).toEqual([
      undefined,
      'b',
      'd',
    ]);
    expect(reviews.enqueue.mock.calls.map(([id]) => id)).toEqual(['x', 'y']);
    expect(result.menu_item).toEqual({ found: 5, enqueued: 5, rejected: 0 });
    expect(result.review).toEqual({ found: 2, enqueued: 2, rejected: 0 });
  });

  it('espera a que la cola quede libre entre una tanda y la siguiente (#266)', async () => {
    const { queue, logger } = setup();
    const order: string[] = [];
    const items = fakeEntity('menu_item', ['a', 'b', 'c'], (id) => {
      order.push(`encola ${id}`);
      return true;
    });
    queue.whenIdle.mockImplementation(() => {
      order.push('espera');
      return Promise.resolve();
    });

    await reconcileMissingEmbeddings({
      queue,
      entities: [items],
      logger,
      signal: new AbortController().signal,
      batchSize: 2,
    });

    expect(order).toEqual(['encola a', 'encola b', 'espera', 'encola c', 'espera']);
  });

  it('cuenta lo que rechaza una cola llena y sigue con el resto (#266)', async () => {
    const { queue, logger } = setup();
    const items = fakeEntity('menu_item', ['a', 'b', 'c'], (id) => id !== 'b');

    const result = await reconcileMissingEmbeddings({
      queue,
      entities: [items],
      logger,
      signal: new AbortController().signal,
    });

    expect(result.menu_item).toEqual({ found: 3, enqueued: 2, rejected: 1 });
  });

  it('sin pendientes no encola nada y lo registra (#266)', async () => {
    const { queue, logger } = setup();
    const items = fakeEntity('menu_item', []);
    const reviews = fakeEntity('review', []);

    await reconcileMissingEmbeddings({
      queue,
      entities: [items, reviews],
      logger,
      signal: new AbortController().signal,
    });

    expect(items.enqueue).not.toHaveBeenCalled();
    expect(reviews.enqueue).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenLastCalledWith(
      expect.objectContaining({
        event: 'assistant.embedding_reconcile_completed',
        aborted: false,
      }),
      expect.any(String),
    );
  });

  it('corta entre tandas si se aborta, por ejemplo al apagar el servidor (#266)', async () => {
    const { queue, logger } = setup();
    const controller = new AbortController();
    const items = fakeEntity('menu_item', ['a', 'b', 'c', 'd']);
    const reviews = fakeEntity('review', ['x']);
    queue.whenIdle.mockImplementation(() => {
      controller.abort();
      return Promise.resolve();
    });

    const result = await reconcileMissingEmbeddings({
      queue,
      entities: [items, reviews],
      logger,
      signal: controller.signal,
      batchSize: 2,
    });

    expect(items.enqueue.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
    expect(reviews.listMissingIds).not.toHaveBeenCalled();
    expect(result.menu_item.enqueued).toBe(2);
    expect(logger.info).toHaveBeenLastCalledWith(
      expect.objectContaining({ aborted: true }),
      expect.any(String),
    );
  });

  it('con una cantidad de pendientes igual al tamaño de la tanda pide una más y termina (#266)', async () => {
    const { queue, logger } = setup();
    const items = fakeEntity('menu_item', ['a', 'b', 'c', 'd']);

    const result = await reconcileMissingEmbeddings({
      queue,
      entities: [items],
      logger,
      signal: new AbortController().signal,
      batchSize: 2,
    });

    expect(items.listMissingIds).toHaveBeenCalledTimes(3);
    expect(result.menu_item.enqueued).toBe(4);
  });

  it('si el listado falla propaga el error, no sigue con las demás entidades y no registra el final (#266)', async () => {
    const { queue, logger } = setup();
    const items = fakeEntity('menu_item', ['a']);
    items.listMissingIds.mockRejectedValueOnce(new Error('base caída'));
    const reviews = fakeEntity('review', ['x']);

    await expect(
      reconcileMissingEmbeddings({
        queue,
        entities: [items, reviews],
        logger,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('base caída');

    expect(reviews.listMissingIds).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalledWith(
      expect.objectContaining({ event: 'assistant.embedding_reconcile_completed' }),
      expect.any(String),
    );
  });

  it('si encolar lanza, propaga el error y no cuenta ese id (#266)', async () => {
    const { queue, logger } = setup();
    const items = fakeEntity('menu_item', ['a', 'b'], (id) => {
      if (id === 'b') throw new Error('falló encolar');
      return true;
    });

    await expect(
      reconcileMissingEmbeddings({
        queue,
        entities: [items],
        logger,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('falló encolar');

    expect(items.enqueue).toHaveBeenCalledTimes(2);
  });

  it('si la señal ya estaba abortada no pide ni encola nada (#266)', async () => {
    const { queue, logger } = setup();
    const items = fakeEntity('menu_item', ['a']);
    const controller = new AbortController();
    controller.abort();

    await reconcileMissingEmbeddings({
      queue,
      entities: [items],
      logger,
      signal: controller.signal,
    });

    expect(items.listMissingIds).not.toHaveBeenCalled();
    expect(items.enqueue).not.toHaveBeenCalled();
  });

  it('con la cola real y un tope chico no rechaza nada porque espera entre tandas (#266)', async () => {
    const queue = createEmbeddingTaskQueue({ maxPending: 3, onTaskError: vi.fn() });
    const ids = Array.from({ length: 12 }, (_, index) => 'id-' + String(index).padStart(2, '0'));
    const computed: string[] = [];
    const items = fakeEntity('menu_item', ids, (id) =>
      queue.enqueue('menu_item:' + id, () =>
        Promise.resolve().then(() => {
          computed.push(id);
        }),
      ),
    );

    const result = await reconcileMissingEmbeddings({
      queue,
      entities: [items],
      logger: { info: vi.fn() },
      signal: new AbortController().signal,
      batchSize: 2,
    });

    expect(result.menu_item).toEqual({ found: 12, enqueued: 12, rejected: 0 });
    expect(computed).toEqual(ids);
  });
});
