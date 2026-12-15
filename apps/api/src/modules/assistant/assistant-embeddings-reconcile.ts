import type { ReconcilableEmbeddingTaskQueue } from './assistant-embeddings.ts';

export type ReconcileEntity = {
  entity: 'menu_item' | 'review';
  /** Ids con el embedding en NULL, ordenados y posteriores a `afterId` (keyset). */
  listMissingIds(limit: number, afterId?: string): Promise<string[]>;
  /** Encola el cálculo de un id. `false` si la cola está llena (quien encola ya lo registra). */
  enqueue(id: string): boolean;
};

type ReconcileLogger = {
  info(fields: Record<string, unknown>, message: string): void;
};

type ReconcileOptions = {
  queue: Pick<ReconcilableEmbeddingTaskQueue, 'whenIdle'>;
  entities: readonly ReconcileEntity[];
  logger: ReconcileLogger;
  signal: AbortSignal;
  /** Tamaño de cada tanda; tiene que ser bastante menor que el tope de la cola. */
  batchSize?: number;
};

type EntityResult = { found: number; enqueued: number; rejected: number };

/**
 * Completa los embeddings que quedaron en NULL (seed, reinicios con la cola a medio procesar,
 * tareas que fallaron) sin correr el backfill a mano.
 *
 * Va por tandas y espera a que la cola quede libre entre una y otra: no supera su tope y deja
 * lugar a los guardados de la web. Recorre por keyset sobre `id`, así que un id que falla y
 * sigue en NULL no se vuelve a pedir en esta pasada; se reintenta en el próximo arranque.
 */
export async function reconcileMissingEmbeddings({
  queue,
  entities,
  logger,
  signal,
  batchSize = 25,
}: ReconcileOptions): Promise<Record<ReconcileEntity['entity'], EntityResult>> {
  const results: Record<ReconcileEntity['entity'], EntityResult> = {
    menu_item: { found: 0, enqueued: 0, rejected: 0 },
    review: { found: 0, enqueued: 0, rejected: 0 },
  };
  logger.info(
    { event: 'assistant.embedding_reconcile_started', batchSize },
    'Reconciliando embeddings pendientes',
  );

  for (const source of entities) {
    const result = results[source.entity];
    let afterId: string | undefined;

    while (!signal.aborted) {
      const ids = await source.listMissingIds(batchSize, afterId);
      if (ids.length === 0) break;

      for (const id of ids) {
        if (signal.aborted) break;
        result.found += 1;
        if (source.enqueue(id)) result.enqueued += 1;
        else result.rejected += 1;
      }
      afterId = ids[ids.length - 1];

      await queue.whenIdle();
      if (ids.length < batchSize) break;
    }
  }

  logger.info(
    {
      event: 'assistant.embedding_reconcile_completed',
      aborted: signal.aborted,
      menuItems: results.menu_item,
      reviews: results.review,
    },
    'Terminó la reconciliación de embeddings pendientes',
  );
  return results;
}
