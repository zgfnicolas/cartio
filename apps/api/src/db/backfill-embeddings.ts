import { parseArgs } from 'node:util';
import { createDb } from './client.ts';
import { describeDatabaseTarget, resolveDatabaseUrl } from './database-url.ts';
import { logger } from '../logger.ts';
import { passageEmbedder } from '../modules/assistant/assistant-embeddings.ts';
import { createMenuRepository } from '../modules/menu/menu.repository.ts';
import { createReviewsRepository } from '../modules/reviews/reviews.repository.ts';

const { values } = parseArgs({
  options: {
    apply: { type: 'boolean', default: false },
    limit: { type: 'string', default: '500' },
  },
  strict: true,
});

if (!values.apply) {
  throw new Error(
    'El backfill modifica solo embeddings NULL. Para ejecutarlo, agregá --apply y verificá DATABASE_URL.',
  );
}

const limit = Number(values.limit);
if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) {
  throw new Error('--limit tiene que ser un entero entre 1 y 5000 por tipo de entidad.');
}

const databaseUrl = resolveDatabaseUrl(process.env);
const target = describeDatabaseTarget(databaseUrl);
const db = createDb(databaseUrl);
const menuRepository = createMenuRepository(db);
const reviewsRepository = createReviewsRepository(db);

async function backfill<Entity extends { id: string }>(
  entity: 'menu_item' | 'review',
  sources: readonly Entity[],
  embed: (source: Entity) => Promise<number[]>,
  saveIfCurrent: (source: Entity, embedding: number[]) => Promise<boolean>,
) {
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const source of sources) {
    let embedding: number[];
    try {
      embedding = await embed(source);
    } catch (error) {
      failed += 1;
      logger.warn(
        {
          event: 'assistant.embedding_backfill_item_failed',
          entity,
          id: source.id,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
        'Falló el cálculo del embedding durante el backfill',
      );
      continue;
    }

    if (await saveIfCurrent(source, embedding)) updated += 1;
    else skipped += 1;
  }

  return { found: sources.length, updated, skipped, failed };
}

try {
  logger.info(
    { event: 'assistant.embedding_backfill_started', target, limitPerEntity: limit },
    'Empieza el backfill de embeddings pendientes',
  );

  const [menuItems, reviews] = await Promise.all([
    menuRepository.listMenuItemsMissingEmbeddings(limit),
    reviewsRepository.listReviewsMissingEmbeddings(limit),
  ]);
  const menuResult = await backfill(
    'menu_item',
    menuItems,
    (source) => passageEmbedder.embedMenuItem(source),
    (source, embedding) => menuRepository.saveMenuItemEmbeddingIfCurrent(source, embedding),
  );
  const reviewResult = await backfill(
    'review',
    reviews,
    (source) => passageEmbedder.embedReview(source),
    (source, embedding) => reviewsRepository.saveReviewEmbeddingIfCurrent(source, embedding),
  );

  logger.info(
    {
      event: 'assistant.embedding_backfill_completed',
      target,
      menuItems: menuResult,
      reviews: reviewResult,
    },
    'Terminó el backfill de embeddings',
  );
  if (menuResult.failed > 0 || reviewResult.failed > 0) process.exitCode = 1;
} finally {
  await db.$client.end();
}
