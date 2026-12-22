import type { AssistantQuerySpec } from '@cartio/shared';
import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import { createAssistantPlanCacheRepository } from '../../src/modules/assistant/assistant-plan-cache.repository.ts';
import { normalizePlanCacheQuestion } from '../../src/modules/assistant/assistant-plan-cache.rules.ts';

const db = createDb(inject('databaseUrl'));
const NOW = new Date('2026-12-22T03:00:00.000Z');
const CUTOFF = new Date('2026-11-22T03:00:00.000Z');
const PROMPT_V1 = 'plan-v1-test';

function unitVector(axis: number, secondaryWeight = 0): number[] {
  const vector = Array.from({ length: 384 }, () => 0);
  vector[axis] = 1;
  if (secondaryWeight !== 0) {
    vector[axis + 1] = secondaryWeight;
  }
  const norm = Math.hypot(...vector);
  return vector.map((value) => value / norm);
}

const CAFE_PLAN: AssistantQuerySpec = {
  target: 'dish',
  keywords: ['café'],
  entities: [],
  hard: { priceRanges: [1, 2] },
  exclude: {},
  soft: [],
  sort: [],
  ambiguity: [],
};

const PIZZA_PLAN: AssistantQuerySpec = {
  target: 'dish',
  keywords: ['pizza'],
  entities: [],
  hard: {},
  exclude: {},
  soft: [],
  sort: [],
  ambiguity: [],
};

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE assistant_plan_cache`);
});

afterAll(async () => db.$client.end());

describe('repositorio assistant_plan_cache con pgvector (RN-45)', () => {
  it('rn45 resuelve coincidencia exacta, ignora vencidas o de otra versión y consulta similitud con HNSW', async () => {
    const repository = createAssistantPlanCacheRepository(db);
    const cafeEmbedding = unitVector(0);

    const indexes = await db.execute<{ indexname: string; indexdef: string }>(sql`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE tablename = 'assistant_plan_cache'
    `);
    expect(
      indexes.rows.some(
        (row) =>
          row.indexname === 'ix_assistant_plan_cache_embedding' &&
          row.indexdef.includes('USING hnsw') &&
          row.indexdef.includes('vector_cosine_ops'),
      ),
    ).toBe(true);

    await repository.upsert({
      questionNormalized: normalizePlanCacheQuestion('¿Dónde hay café barato?'),
      embedding: cafeEmbedding,
      spec: CAFE_PLAN,
      promptVersion: PROMPT_V1,
      now: NOW,
    });
    // Inserta una fila vencida y otra de distinta prompt_version sin purgar todavía.
    await repository.upsert({
      questionNormalized: 'cafe vencido',
      embedding: unitVector(0, 0.01),
      spec: CAFE_PLAN,
      promptVersion: PROMPT_V1,
      now: new Date('2026-11-10T00:00:00.000Z'),
    });
    await repository.upsert({
      questionNormalized: 'cafe version vieja',
      embedding: unitVector(0, 0.01),
      spec: CAFE_PLAN,
      promptVersion: 'plan-v0-old',
      now: NOW,
    });
    await repository.upsert({
      questionNormalized: normalizePlanCacheQuestion('pizza con delivery'),
      embedding: unitVector(10),
      spec: PIZZA_PLAN,
      promptVersion: PROMPT_V1,
      now: NOW,
    });

    // Antes de cualquier poda, las lecturas ya filtran vencidas y versiones viejas.
    await expect(
      repository.findExact({
        questionNormalized: 'cafe vencido',
        promptVersion: PROMPT_V1,
        cutoff: CUTOFF,
      }),
    ).resolves.toBeUndefined();
    await expect(
      repository.findExact({
        questionNormalized: 'cafe version vieja',
        promptVersion: PROMPT_V1,
        cutoff: CUTOFF,
      }),
    ).resolves.toBeUndefined();

    const exact = await repository.findExact({
      questionNormalized: 'donde hay cafe barato',
      promptVersion: PROMPT_V1,
      cutoff: CUTOFF,
    });
    if (!exact) throw new Error('Se esperaba fila exacta');
    expect(exact.hits).toBe(0);

    // recordHit incrementa hits y nunca retrocede last_used_at ante un timestamp anterior.
    await repository.recordHit(exact.id, new Date('2026-12-22T04:00:00.000Z'));
    await repository.recordHit(exact.id, new Date('2026-12-22T01:00:00.000Z'));
    const [afterHit] = (
      await db.execute<{ hits: number; last_used_at: Date }>(
        sql`SELECT hits, last_used_at FROM assistant_plan_cache WHERE id = ${exact.id}`,
      )
    ).rows;
    expect(afterHit?.hits).toBe(2);
    expect(new Date(afterHit?.last_used_at ?? 0).toISOString()).toBe('2026-12-22T04:00:00.000Z');

    const nearest = await repository.findNearest({
      embedding: unitVector(0, 0.1),
      promptVersion: PROMPT_V1,
      cutoff: CUTOFF,
      limit: 1,
    });
    expect(nearest).toHaveLength(1);
    expect(nearest[0]?.questionNormalized).toBe('donde hay cafe barato');
    expect(nearest[0]?.cosineDistance).toBeLessThan(0.02);
  });

  it('rn45 purga vencidas, versiones viejas, desempata por hits y respeta maxEntries en transacción', async () => {
    const repository = createAssistantPlanCacheRepository(db);

    await repository.transaction(async (tx) => {
      await tx.upsert({
        questionNormalized: 'pregunta version vieja',
        embedding: unitVector(1),
        spec: CAFE_PLAN,
        promptVersion: 'plan-v0-old',
        now: NOW,
      });
      // Vencida respecto a CUTOFF (2026-11-22): debe purgarse incluso con maxEntries amplio.
      await tx.upsert({
        questionNormalized: 'pregunta realmente vencida',
        embedding: unitVector(2),
        spec: CAFE_PLAN,
        promptVersion: PROMPT_V1,
        now: new Date('2026-11-15T00:00:00.000Z'),
      });
      await tx.deleteObsolete({ promptVersion: PROMPT_V1, cutoff: CUTOFF });
      await tx.pruneToMaxEntries(10);
    });

    const afterTtl = await db.execute<{ question_normalized: string }>(
      sql`SELECT question_normalized FROM assistant_plan_cache`,
    );
    expect(afterTtl.rows).toEqual([]);

    // Empate de last_used_at: debe conservar la que tiene más hits.
    await repository.upsert({
      questionNormalized: 'empate pocos hits',
      embedding: unitVector(3),
      spec: CAFE_PLAN,
      promptVersion: PROMPT_V1,
      now: new Date('2026-12-20T00:00:00.000Z'),
    });
    await repository.upsert({
      questionNormalized: 'empate muchos hits',
      embedding: unitVector(4),
      spec: PIZZA_PLAN,
      promptVersion: PROMPT_V1,
      now: new Date('2026-12-20T00:00:00.000Z'),
    });
    const highHit = await repository.findExact({
      questionNormalized: 'empate muchos hits',
      promptVersion: PROMPT_V1,
      cutoff: CUTOFF,
    });
    if (!highHit) throw new Error('Se esperaba fila de muchos hits');
    await repository.recordHit(highHit.id, new Date('2026-12-20T00:00:00.000Z'));

    await repository.transaction(async (tx) => {
      await tx.upsert({
        questionNormalized: 'pregunta nueva',
        embedding: unitVector(5),
        spec: PIZZA_PLAN,
        promptVersion: PROMPT_V1,
        now: NOW,
      });
      await tx.deleteObsolete({ promptVersion: PROMPT_V1, cutoff: CUTOFF });
      await tx.pruneToMaxEntries(2);
    });

    const kept = await db.execute<{ question_normalized: string }>(
      sql`SELECT question_normalized FROM assistant_plan_cache ORDER BY question_normalized`,
    );
    expect(kept.rows.map((row) => row.question_normalized)).toEqual([
      'empate muchos hits',
      'pregunta nueva',
    ]);

    await repository.transaction((tx) => tx.pruneToMaxEntries(0));
    const afterZero = await db.execute<{ total: string }>(
      sql`SELECT count(*)::text AS total FROM assistant_plan_cache`,
    );
    expect(afterZero.rows[0]?.total).toBe('0');
  });

  it('rn45 resiste concurrencia en recordHit y upsert, conserva o resetea hits según prompt_version', async () => {
    const repository = createAssistantPlanCacheRepository(db);
    await Promise.all([
      repository.upsert({
        questionNormalized: 'cafe barato',
        embedding: unitVector(0),
        spec: CAFE_PLAN,
        promptVersion: PROMPT_V1,
        now: NOW,
      }),
      repository.upsert({
        questionNormalized: 'cafe barato',
        embedding: unitVector(0),
        spec: CAFE_PLAN,
        promptVersion: PROMPT_V1,
        now: NOW,
      }),
    ]);

    const initial = await repository.findExact({
      questionNormalized: 'cafe barato',
      promptVersion: PROMPT_V1,
      cutoff: CUTOFF,
    });
    if (!initial) throw new Error('Se esperaba fila inicial');

    await Promise.all([
      repository.recordHit(initial.id, NOW),
      repository.recordHit(initial.id, NOW),
      repository.recordHit(initial.id, NOW),
    ]);

    // Mismo prompt_version conserva hits = 3 y actualiza spec.
    await repository.upsert({
      questionNormalized: 'cafe barato',
      embedding: unitVector(0),
      spec: { ...CAFE_PLAN, sort: [{ by: 'score', direction: 'desc' }] },
      promptVersion: PROMPT_V1,
      now: NOW,
    });
    const sameVersion = await repository.findExact({
      questionNormalized: 'cafe barato',
      promptVersion: PROMPT_V1,
      cutoff: CUTOFF,
    });
    expect(sameVersion?.hits).toBe(3);
    expect(sameVersion?.spec).toMatchObject({ sort: [{ by: 'score', direction: 'desc' }] });

    // Nuevo prompt_version resetea hits a 0.
    await repository.upsert({
      questionNormalized: 'cafe barato',
      embedding: unitVector(0),
      spec: PIZZA_PLAN,
      promptVersion: 'plan-v2-next',
      now: NOW,
    });
    const nextVersion = await repository.findExact({
      questionNormalized: 'cafe barato',
      promptVersion: 'plan-v2-next',
      cutoff: CUTOFF,
    });
    expect(nextVersion?.hits).toBe(0);
  });

  it('hace cumplir las restricciones CHECK y UNIQUE de assistant_plan_cache en PostgreSQL', async () => {
    const expectPgError = async (
      statement: Promise<unknown>,
      code: string,
      constraintName: string,
    ) => {
      try {
        await statement;
        throw new Error(`Debió fallar ${constraintName}`);
      } catch (error) {
        const pgError =
          typeof error === 'object' && error !== null && 'cause' in error && error.cause
            ? (error.cause as { code?: string; constraint?: string })
            : (error as { code?: string; constraint?: string });
        expect(pgError.code).toBe(code);
        expect(pgError.constraint).toBe(constraintName);
      }
    };

    const vecLiteral = `[${unitVector(0).join(',')}]`;
    await expectPgError(
      db.execute(
        sql`INSERT INTO assistant_plan_cache (question_normalized, embedding, spec, prompt_version) VALUES ('', ${vecLiteral}::vector, '{}'::jsonb, 'v1')`,
      ),
      '23514',
      'ck_assistant_plan_cache_question_length',
    );
    await expectPgError(
      db.execute(
        sql`INSERT INTO assistant_plan_cache (question_normalized, embedding, spec, prompt_version) VALUES ('cafe', ${vecLiteral}::vector, '{}'::jsonb, '')`,
      ),
      '23514',
      'ck_assistant_plan_cache_prompt_version_length',
    );
    await expectPgError(
      db.execute(
        sql`INSERT INTO assistant_plan_cache (question_normalized, embedding, spec, prompt_version, hits) VALUES ('cafe', ${vecLiteral}::vector, '{}'::jsonb, 'v1', -1)`,
      ),
      '23514',
      'ck_assistant_plan_cache_hits',
    );

    await db.execute(
      sql`INSERT INTO assistant_plan_cache (question_normalized, embedding, spec, prompt_version) VALUES ('unica', ${vecLiteral}::vector, '{}'::jsonb, 'v1')`,
    );
    await expectPgError(
      db.execute(
        sql`INSERT INTO assistant_plan_cache (question_normalized, embedding, spec, prompt_version) VALUES ('unica', ${vecLiteral}::vector, '{}'::jsonb, 'v1')`,
      ),
      '23505',
      'uq_assistant_plan_cache_question',
    );
  });
});
