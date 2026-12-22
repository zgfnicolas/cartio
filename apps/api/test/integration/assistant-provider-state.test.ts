import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import { createAssistantProviderStateRepository } from '../../src/modules/assistant/assistant-provider-state.repository.ts';

const db = createDb(inject('databaseUrl'));
const START = new Date('2026-12-21T15:00:00.000Z');

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE assistant_provider_state`);
});

afterAll(async () => db.$client.end());

describe('repositorio assistant_provider_state (RN-44, RN-31)', () => {
  it('rn44 persiste pausas entre instancias y conserva el mayor paused_until bajo concurrencia', async () => {
    const repoA = createAssistantProviderStateRepository(db);
    const key = 'groq:openai/gpt-oss-120b';
    const shortPause = new Date(START.getTime() + 30_000);
    const dailyPause = new Date('2026-12-22T00:00:00.000Z');

    await Promise.all([
      repoA.recordPause({
        providerKey: key,
        pausedUntil: dailyPause,
        pauseReason: 'rate_limit_daily',
        now: START,
      }),
      repoA.recordPause({
        providerKey: key,
        pausedUntil: shortPause,
        pauseReason: 'transient',
        now: START,
      }),
    ]);

    // Una instancia nueva del repositorio (simula reinicio de Render) lee la pausa intacta.
    const repoB = createAssistantProviderStateRepository(db);
    const states = await repoB.findByKeys([key, 'openrouter:z-ai/glm-5.3:free']);
    const saved = states.get(key);
    expect(saved).toBeDefined();
    expect(saved?.pausedUntil?.toISOString()).toBe(dailyPause.toISOString());
    expect(saved?.pauseReason).toBe('rate_limit_daily');
    expect(states.get('openrouter:z-ai/glm-5.3:free')).toBeUndefined();
    expect((await repoB.findByKeys([])).size).toBe(0);
  });

  it('rn31 y rn44 acumula tokens en día UTC (no ART), resiste escrituras fuera de orden y reinicia en día UTC nuevo', async () => {
    const repo = createAssistantProviderStateRepository(db);
    const key = 'groq:openai/gpt-oss-120b';

    await Promise.all([
      repo.recordTokenUsage({ providerKey: key, tokens: 1_200, now: START }),
      repo.recordTokenUsage({ providerKey: key, tokens: 800, now: START }),
      repo.recordTokenUsage({ providerKey: key, tokens: 500, now: START }),
    ]);

    let state = (await repo.findByKeys([key])).get(key);
    expect(state?.tokensUsedToday).toBe(2_500);
    expect(state?.usageDay).toBe('2026-12-21');

    // 23:30 -03:00 del 21/12 ya es 02:30Z del 22/12: RN-44 usa corte UTC, no BUSINESS_TZ (RN-40).
    const nextUtcDay = new Date('2026-12-21T23:30:00.000-03:00');
    await repo.recordTokenUsage({ providerKey: key, tokens: 400, now: nextUtcDay });
    state = (await repo.findByKeys([key])).get(key);
    expect(state?.tokensUsedToday).toBe(400);
    expect(state?.usageDay).toBe('2026-12-22');

    // Una escritura rezagada del día anterior (23:59Z del 21/12) no retrocede usage_day ni borra tokens.
    const lateOldDay = new Date('2026-12-21T23:59:59.000Z');
    await repo.recordTokenUsage({ providerKey: key, tokens: 999, now: lateOldDay });
    await repo.recordPause({
      providerKey: key,
      pausedUntil: new Date('2026-12-22T03:00:00.000Z'),
      pauseReason: 'transient',
      now: lateOldDay,
    });
    state = (await repo.findByKeys([key])).get(key);
    expect(state?.usageDay).toBe('2026-12-22');
    expect(state?.tokensUsedToday).toBe(400);
    expect(state?.pausedUntil?.toISOString()).toBe('2026-12-22T03:00:00.000Z');
  });

  it('hace cumplir las tres restricciones CHECK de assistant_provider_state en PostgreSQL', async () => {
    const expectCheckViolation = async (statement: Promise<unknown>, constraintName: string) => {
      try {
        await statement;
        throw new Error(`Debió fallar la restricción ${constraintName}`);
      } catch (error) {
        const pgError =
          typeof error === 'object' && error !== null && 'cause' in error && error.cause
            ? (error.cause as { code?: string; constraint?: string })
            : (error as { code?: string; constraint?: string });
        expect(pgError.code).toBe('23514');
        expect(pgError.constraint).toBe(constraintName);
      }
    };

    await expectCheckViolation(
      db.execute(
        sql`INSERT INTO assistant_provider_state (provider_key, usage_day) VALUES ('ab', '2026-12-21')`,
      ),
      'ck_assistant_provider_state_key_length',
    );
    await expectCheckViolation(
      db.execute(
        sql`INSERT INTO assistant_provider_state (provider_key, tokens_used_today, usage_day) VALUES ('groq:ok', -1, '2026-12-21')`,
      ),
      'ck_assistant_provider_state_tokens',
    );
    await expectCheckViolation(
      db.execute(
        sql`INSERT INTO assistant_provider_state (provider_key, pause_reason, usage_day) VALUES ('groq:ok', 'invalid_reason', '2026-12-21')`,
      ),
      'ck_assistant_provider_state_pause_reason',
    );
  });
});
