import { parseArgs } from 'node:util';
import { logger } from '../logger.ts';
import { backfillReviewRedaction } from '../modules/reviews/reviews-redaction-backfill.ts';
import { createReviewsRedactionRepository } from '../modules/reviews/reviews-redaction.repository.ts';
import { loadRedactionExceptions } from '../modules/reviews/reviews-redaction.ts';
import { createDb } from './client.ts';
import { describeDatabaseTarget, resolveDatabaseUrl } from './database-url.ts';

// Anonimiza a mano las reseñas y respuestas pendientes (RN-42, #322). La API ya lo hace sola al
// arrancar; esto sirve para correrlo sin reiniciar. Solo escribe las columnas *_redacted y
// redaction_version (y deja en NULL el embedding de lo que reprocesa); el original no se toca.
const { values } = parseArgs({
  options: { apply: { type: 'boolean', default: false } },
  strict: true,
});

const databaseUrl = resolveDatabaseUrl(process.env);
const target = describeDatabaseTarget(databaseUrl);
const db = createDb(databaseUrl);
const repository = createReviewsRedactionRepository(db);

try {
  const pending = await repository.countPending();
  console.log(
    `Base: ${target}. Pendientes: ${pending.reviews} reseñas y ${pending.replies} respuestas.`,
  );
  if (!values.apply) {
    console.log('Simulación: no se escribió nada. Para anonimizar, agregá --apply.');
  } else {
    const result = await backfillReviewRedaction({
      repository,
      loadExceptions: (merchantId) => loadRedactionExceptions(db, merchantId),
      logger,
    });
    console.log(
      `Listo: ${result.reviews} reseñas y ${result.replies} respuestas anonimizadas; ${result.skipped} salteadas.`,
    );
    console.log(`Datos tachados por tipo: ${JSON.stringify(result.findings)}`);
  }
} finally {
  await db.$client.end();
}
