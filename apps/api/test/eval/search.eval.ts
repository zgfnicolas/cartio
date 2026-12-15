// Evaluación de la búsqueda del asistente (#275). No corre en el CI: levanta PostgreSQL con
// Testcontainers, carga el seed de demo, calcula los embeddings con el modelo local real y
// mide Recall@5 y MRR de las herramientas de platos, comercios y reseñas.
// Uso: npm run eval:search -w apps/api (necesita Docker y el modelo en apps/api/.cache).
import { and, eq, isNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import { runSeed } from '../../src/db/seed/run-seed.ts';
import { menuItems, merchants, reviews } from '../../src/db/schema/index.ts';
import { passageEmbedder } from '../../src/modules/assistant/assistant-embeddings.ts';
import { createMenuAssistantRepository } from '../../src/modules/menu/menu-assistant.repository.ts';
import { createMenuAssistantService } from '../../src/modules/menu/menu-assistant.service.ts';
import { createMerchantAssistantRepository } from '../../src/modules/merchants/merchants-assistant.repository.ts';
import { createMerchantAssistantService } from '../../src/modules/merchants/merchants-assistant.service.ts';
import { createReviewsAssistantRepository } from '../../src/modules/reviews/reviews-assistant.repository.ts';
import { createReviewsAssistantService } from '../../src/modules/reviews/reviews-assistant.service.ts';
import { evalCases, normalizeForEval, type EvalCase, type EvalTool } from './search-queries.ts';

const NOW = new Date('2026-12-13T15:00:00-03:00');
const TOP = 5;
const REVIEW_TEXT_LENGTH = 300;

// Pisos de regresión (#275), con margen sobre lo medido: Recall@5 total 85 %, MRR 0,95 y faltas de
// ortografía 68 %. Si bajan, se rompió un umbral, el armado del texto o la búsqueda. Si el cambio
// es a propósito, se vuelve a medir y se actualizan acá y en docs/plans/275-*.md.
const MIN_TOTAL_RECALL = 0.8;
const MIN_TOTAL_MRR = 0.9;
const MIN_TYPO_RECALL = 0.6;

const db = createDb(inject('databaseUrl'));

type CaseResult = {
  id: string;
  tool: EvalTool;
  kind: EvalCase['kind'];
  query: string;
  returned: number;
  relevantTotal: number;
  hits: number;
  recall: number | undefined;
  precision: number | undefined;
  reciprocalRank: number | undefined;
  firstRank: number | undefined;
  top: string[];
};

beforeAll(async () => {
  await runSeed(db, { now: NOW, passwordHashes: { demo: 'hash-demo', admin: 'hash-admin' } });

  await passageEmbedder.preload();
  const items = await db
    .select({
      id: menuItems.id,
      name: menuItems.name,
      description: menuItems.description,
      tags: menuItems.tags,
    })
    .from(menuItems);
  for (const item of items) {
    const embedding = await passageEmbedder.embedMenuItem(item);
    await db.update(menuItems).set({ embedding }).where(eq(menuItems.id, item.id));
  }
  const published = await db
    .select({ id: reviews.id, title: reviews.title, body: reviews.body })
    .from(reviews);
  for (const review of published) {
    const embedding = await passageEmbedder.embedReview(review);
    await db.update(reviews).set({ embedding }).where(eq(reviews.id, review.id));
  }
}, 900_000);

afterAll(async () => {
  await db.$client.end();
});

/** Texto contra el que se compara la expresión de relevancia de cada herramienta. */
async function loadGroundTruth(): Promise<Record<EvalTool, string[]>> {
  const dishes = await db
    .select({
      name: menuItems.name,
      description: menuItems.description,
      merchantName: merchants.name,
    })
    .from(menuItems)
    .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
    .where(
      and(eq(merchants.active, true), isNull(menuItems.archivedAt), eq(menuItems.available, true)),
    );
  const shops = await db
    .select({ name: merchants.name, typeSlug: merchants.typeSlug })
    .from(merchants)
    .where(eq(merchants.active, true));
  const opinions = await db
    .select({
      title: reviews.title,
      body: sql<string>`left(${reviews.body}, ${REVIEW_TEXT_LENGTH})`,
    })
    .from(reviews)
    .innerJoin(merchants, eq(merchants.id, reviews.merchantId))
    .where(
      and(eq(reviews.status, 'published'), isNull(reviews.deletedAt), eq(merchants.active, true)),
    );

  return {
    menu: dishes.map((row) =>
      normalizeForEval(`${row.name} ${row.description ?? ''} ${row.merchantName}`),
    ),
    merchants: shops.map((row) => normalizeForEval(`${row.name} ${row.typeSlug}`)),
    reviews: opinions.map((row) => normalizeForEval(`${row.title ?? ''} ${row.body}`)),
  };
}

function setupSearchers() {
  const menu = createMenuAssistantService({
    repository: createMenuAssistantRepository(db),
    embedQuery: (text) => passageEmbedder.embedQuery(text),
  });
  const shops = createMerchantAssistantService({
    repository: createMerchantAssistantRepository(db),
    now: () => NOW,
  });
  const opinions = createReviewsAssistantService({
    repository: createReviewsAssistantRepository(db),
    embedQuery: (text) => passageEmbedder.embedQuery(text),
  });

  return {
    async menu(query: string) {
      const { results } = await menu.searchItems({ query, near: false, limit: TOP });
      return results.map((row) => ({
        label: `${row.name} · ${row.merchantName} (${row.similarity.toFixed(2)})`,
        text: normalizeForEval(`${row.name} ${row.description ?? ''} ${row.merchantName}`),
      }));
    },
    async merchants(query: string) {
      const { results } = await shops.search({ query, openNow: false, near: false, limit: TOP });
      return results.map((row) => ({
        label: row.name,
        text: normalizeForEval(`${row.name} ${row.typeSlug}`),
      }));
    },
    async reviews(query: string) {
      const { results } = await opinions.search({ query, limit: TOP });
      return results.map((row) => ({
        label: `${row.title ?? row.excerpt.slice(0, 40)} · ${row.merchantName}`,
        text: normalizeForEval(`${row.title ?? ''} ${row.excerpt}`),
      }));
    },
  };
}

function mean(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

const percent = (value: number | undefined) =>
  value === undefined ? '—' : `${(value * 100).toFixed(0)}%`;

describe('evaluación de la búsqueda del asistente', () => {
  it('mide Recall@5 y MRR por herramienta y por tipo de consulta', async () => {
    const truth = await loadGroundTruth();
    const searchers = setupSearchers();
    const results: CaseResult[] = [];

    for (const testCase of evalCases) {
      const rows = await searchers[testCase.tool](testCase.query);
      const relevantTotal = truth[testCase.tool].filter((text) =>
        testCase.relevant.test(text),
      ).length;
      const relevantRanks = rows
        .map((row, index) => (testCase.relevant.test(row.text) ? index + 1 : undefined))
        .filter((rank): rank is number => rank !== undefined);
      const hits = relevantRanks.length;
      const measurable = relevantTotal > 0;
      const firstRank = relevantRanks[0];

      results.push({
        id: testCase.id,
        tool: testCase.tool,
        kind: testCase.kind,
        query: testCase.query,
        returned: rows.length,
        relevantTotal,
        hits,
        recall: measurable ? hits / Math.min(TOP, relevantTotal) : undefined,
        precision: measurable && rows.length > 0 ? hits / rows.length : undefined,
        reciprocalRank: measurable ? (firstRank ? 1 / firstRank : 0) : undefined,
        firstRank,
        top: rows.map((row) => row.label),
      });
    }

    console.log('\n=== Detalle por consulta ===');
    console.table(
      results.map((result) => ({
        id: result.id,
        herramienta: result.tool,
        tipo: result.kind,
        consulta: result.query,
        relevantes: result.relevantTotal,
        devueltos: result.returned,
        aciertos: result.hits,
        'Recall@5': percent(result.recall),
        'primer acierto': result.firstRank ?? '—',
      })),
    );

    console.log('\n=== Primeros resultados ===');
    for (const result of results) {
      console.log(
        `${result.id} "${result.query}": ${result.top.slice(0, 3).join(' | ') || '(nada)'}`,
      );
    }

    const summary = (rows: CaseResult[]) => ({
      consultas: rows.length,
      'Recall@5': percent(
        mean(rows.flatMap((row) => (row.recall === undefined ? [] : [row.recall]))),
      ),
      'Precisión@5': percent(
        mean(rows.flatMap((row) => (row.precision === undefined ? [] : [row.precision]))),
      ),
      MRR: (
        mean(
          rows.flatMap((row) => (row.reciprocalRank === undefined ? [] : [row.reciprocalRank])),
        ) ?? 0
      ).toFixed(2),
    });
    const measurable = results.filter((result) => result.kind !== 'no-data');

    console.log('\n=== Por herramienta ===');
    console.table(
      Object.fromEntries(
        (['menu', 'merchants', 'reviews'] as const).map((tool) => [
          tool,
          summary(measurable.filter((result) => result.tool === tool)),
        ]),
      ),
    );
    console.log('\n=== Por tipo de consulta ===');
    console.table(
      Object.fromEntries(
        (['simple', 'plural', 'accents', 'typo', 'phrase'] as const).map((kind) => [
          kind,
          summary(measurable.filter((result) => result.kind === kind)),
        ]),
      ),
    );
    console.log('\n=== Total ===');
    console.table({ total: summary(measurable) });

    // Calibración: similitud por significado de las reseñas más parecidas a cada consulta y si
    // son relevantes. El umbral de `reviews-assistant.rules.ts` se elige mirando esta tabla.
    console.log('\n=== Similitud de reseñas (similitud:relevante) ===');
    const reviewsRepository = createReviewsAssistantRepository(db);
    for (const testCase of evalCases.filter((candidate) => candidate.tool === 'reviews')) {
      const { semantic } = await reviewsRepository.findPublishedCandidates({
        embedding: await passageEmbedder.embedQuery(testCase.query),
        text: '',
        candidateLimit: 8,
      });
      const line = semantic
        .map(
          (row) =>
            `${(1 - (row.cosineDistance ?? 1)).toFixed(2)}:${testCase.relevant.test(normalizeForEval(`${row.title ?? ''} ${row.body.slice(0, REVIEW_TEXT_LENGTH)}`)) ? 'si' : 'no'}`,
        )
        .join(' ');
      console.log(`${testCase.id} "${testCase.query}": ${line}`);
    }

    const noData = results.filter((result) => result.kind === 'no-data');
    console.log('\n=== Consultas sin datos (menos devueltos es mejor) ===');
    console.table(
      noData.map((result) => ({
        id: result.id,
        consulta: result.query,
        devueltos: result.returned,
        relevantes: result.relevantTotal,
      })),
    );
    // RN-30: lo que no existe en el sistema no devuelve resultados de relleno.
    expect(noData.map((result) => [result.id, result.returned])).toEqual(
      noData.map((result) => [result.id, 0]),
    );
    const recallOf = (rows: CaseResult[]) =>
      mean(rows.flatMap((row) => (row.recall === undefined ? [] : [row.recall]))) ?? 0;
    const mrrOf = (rows: CaseResult[]) =>
      mean(rows.flatMap((row) => (row.reciprocalRank === undefined ? [] : [row.reciprocalRank]))) ??
      0;
    expect(recallOf(measurable)).toBeGreaterThanOrEqual(MIN_TOTAL_RECALL);
    expect(mrrOf(measurable)).toBeGreaterThanOrEqual(MIN_TOTAL_MRR);
    expect(recallOf(measurable.filter((result) => result.kind === 'typo'))).toBeGreaterThanOrEqual(
      MIN_TYPO_RECALL,
    );
    const unmeasured = results.filter(
      (result) => result.kind !== 'no-data' && result.relevantTotal === 0,
    );
    if (unmeasured.length > 0) {
      console.log(
        `Sin filas relevantes en el seed (fuera de las métricas): ${unmeasured.map((result) => result.id).join(', ')}`,
      );
    }
  }, 300_000);
});
