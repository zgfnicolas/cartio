import assert from 'node:assert/strict';
import { APICallError, type LanguageModel } from 'ai';
import { describe, it, vi } from 'vitest';
import type { AssistantProviderChainEntry } from '../../config/assistant-provider-chain.config.ts';
import {
  utcDayString,
  type AssistantProviderStateRecord,
} from './assistant-provider-chain.rules.ts';
import {
  AssistantProviderChainExhaustedError,
  createAssistantProviderChainService,
} from './assistant-provider-chain.service.ts';
import type {
  AssistantProviderStateRepository,
  RecordProviderPauseInput,
  RecordProviderTokenUsageInput,
} from './assistant-provider-state.repository.ts';

function createInMemoryStateRepository() {
  const rows = new Map<string, AssistantProviderStateRecord>();

  const repository: Pick<
    AssistantProviderStateRepository,
    'findByKeys' | 'recordPause' | 'recordTokenUsage'
  > = {
    findByKeys(keys) {
      const result = new Map<string, AssistantProviderStateRecord>();
      for (const key of keys) {
        const row = rows.get(key);
        if (row) result.set(key, { ...row });
      }
      return Promise.resolve(result);
    },

    recordPause({ providerKey, pausedUntil, pauseReason, now }: RecordProviderPauseInput) {
      const day = utcDayString(now);
      const existing = rows.get(providerKey);
      if (!existing) {
        rows.set(providerKey, {
          providerKey,
          pausedUntil,
          pauseReason,
          tokensUsedToday: 0,
          usageDay: day,
        });
        return Promise.resolve();
      }
      const keepNewPause = !existing.pausedUntil || pausedUntil >= existing.pausedUntil;
      rows.set(providerKey, {
        providerKey,
        pausedUntil:
          !existing.pausedUntil || pausedUntil > existing.pausedUntil
            ? pausedUntil
            : existing.pausedUntil,
        pauseReason: keepNewPause ? pauseReason : existing.pauseReason,
        tokensUsedToday: existing.usageDay === day ? existing.tokensUsedToday : 0,
        usageDay: day,
      });
      return Promise.resolve();
    },

    recordTokenUsage({ providerKey, tokens, now }: RecordProviderTokenUsageInput) {
      if (tokens <= 0) return Promise.resolve();
      const day = utcDayString(now);
      const existing = rows.get(providerKey);
      rows.set(providerKey, {
        providerKey,
        pausedUntil: existing?.pausedUntil ?? null,
        pauseReason: existing?.pauseReason ?? null,
        tokensUsedToday:
          existing && existing.usageDay === day ? existing.tokensUsedToday + tokens : tokens,
        usageDay: day,
      });
      return Promise.resolve();
    },
  };

  return { repository, rows };
}

const GROQ_PRIMARY: AssistantProviderChainEntry = {
  key: 'groq:openai/gpt-oss-120b',
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  apiKey: 'gsk_primary',
  dailyTokenLimit: 100_000,
  capabilities: { tools: true, jsonMode: true },
};

const OPENROUTER_BACKUP: AssistantProviderChainEntry = {
  key: 'openrouter:z-ai/glm-5.3:free',
  provider: 'openrouter',
  model: 'z-ai/glm-5.3:free',
  apiKey: 'sk-or-backup',
  dailyTokenLimit: 50_000,
  capabilities: { tools: true, jsonMode: false },
};

function fakeLanguageModel(entry: AssistantProviderChainEntry): Promise<LanguageModel> {
  return Promise.resolve({
    specificationVersion: 'v4',
    provider: entry.provider,
    modelId: entry.model,
  } as unknown as LanguageModel);
}

function httpError(statusCode: number, headers?: Record<string, string>) {
  return new APICallError({
    message: `HTTP ${statusCode}`,
    url: 'https://api.example.test/v1/chat/completions',
    requestBodyValues: {},
    statusCode,
    ...(headers ? { responseHeaders: headers } : {}),
  });
}

describe('servicio de cadena de proveedores del asistente (RN-44, RN-31, RN-42)', () => {
  it('rn44 ante Groq 429 cambia a OpenRouter, persiste la pausa y registra la llamada sin texto libre', async () => {
    const now = new Date('2026-12-21T15:00:00.000Z');
    const { repository, rows } = createInMemoryStateRepository();
    const infoLogs: unknown[] = [];
    const warnLogs: unknown[] = [];

    const service = createAssistantProviderChainService({
      entries: [GROQ_PRIMARY, OPENROUTER_BACKUP],
      stateRepository: repository,
      createModel: fakeLanguageModel,
      logger: {
        info: (obj: unknown) => {
          infoLogs.push(obj);
        },
        warn: (obj: unknown) => {
          warnLogs.push(obj);
        },
      },
      now: () => now,
    });

    let tick = 0;
    const calledKeys: string[] = [];
    const result = await service.executeCall(
      ({ entry }) => {
        calledKeys.push(entry.key);
        tick += 1;
        if (entry.provider === 'groq') {
          return Promise.reject(httpError(429, { 'retry-after': '45' }));
        }
        return Promise.resolve({
          value: { reply: 'ok' },
          usage: { promptTokens: 200, completionTokens: 100 },
        });
      },
      { allowTrainingProviders: true },
    );

    assert.deepEqual(calledKeys, [GROQ_PRIMARY.key, OPENROUTER_BACKUP.key]);
    assert.equal(result.provider, 'openrouter');
    assert.equal(result.model, OPENROUTER_BACKUP.model);
    assert.equal(result.attempts, 2);
    assert.equal(result.tokensUsed, 300);
    assert.equal(result.latencyMs, 0);
    assert.equal(tick, 2);
    assert.deepEqual(result.value, { reply: 'ok' });

    const groqState = rows.get(GROQ_PRIMARY.key);
    assert.equal(groqState?.pauseReason, 'rate_limit_minute');
    assert.equal(
      groqState?.pausedUntil?.toISOString(),
      new Date(now.getTime() + 45_000).toISOString(),
    );
    assert.equal(rows.get(OPENROUTER_BACKUP.key)?.tokensUsedToday, 300);
    assert.deepEqual(warnLogs, [
      {
        event: 'assistant.provider_switched',
        provider: 'groq',
        model: GROQ_PRIMARY.model,
        pauseReason: 'rate_limit_minute',
        pausedUntil: new Date(now.getTime() + 45_000).toISOString(),
        latencyMs: 0,
      },
    ]);
    assert.ok(!JSON.stringify([...warnLogs, ...infoLogs]).includes('sk-or-backup'));
    assert.deepEqual(infoLogs, [
      {
        event: 'assistant.provider_call',
        provider: 'openrouter',
        model: OPENROUTER_BACKUP.model,
        tokens: 300,
        latencyMs: 0,
        attempts: 2,
      },
    ]);
  });

  it('rn31 y rn44 cuando todos los proveedores fallan o están agotados lanza AssistantProviderChainExhaustedError', async () => {
    const now = new Date('2026-12-21T15:00:00.000Z');
    const { repository } = createInMemoryStateRepository();

    const service = createAssistantProviderChainService({
      entries: [GROQ_PRIMARY, OPENROUTER_BACKUP],
      stateRepository: repository,
      createModel: fakeLanguageModel,
      now: () => now,
    });

    await assert.rejects(
      () =>
        service.executeCall(
          ({ entry }) => {
            const delay = entry.provider === 'groq' ? '90' : '40';
            return Promise.reject(httpError(429, { 'retry-after': delay }));
          },
          { allowTrainingProviders: true },
        ),
      (error: unknown) => {
        assert.ok(error instanceof AssistantProviderChainExhaustedError);
        assert.equal(error.reason, 'provider_chain_exhausted');
        assert.equal(error.retryAfterSeconds, 40);
        return true;
      },
    );

    assert.equal(await service.hasAvailableProvider({ allowTrainingProviders: true }), false);
  });

  it('rn44 ante 400 o validación no cambia de proveedor ni pausa al primero', async () => {
    const now = new Date('2026-12-21T15:00:00.000Z');
    const { repository, rows } = createInMemoryStateRepository();
    const service = createAssistantProviderChainService({
      entries: [GROQ_PRIMARY, OPENROUTER_BACKUP],
      stateRepository: repository,
      createModel: fakeLanguageModel,
      now: () => now,
    });

    const callSpy = vi.fn(() => Promise.reject(httpError(400)));
    await assert.rejects(() => service.executeCall(callSpy));

    assert.equal(callSpy.mock.calls.length, 1);
    assert.equal(rows.size, 0);
  });

  it('rn44 la pausa sobrevive a un reinicio del servicio y el proveedor vuelve cuando vence', async () => {
    let clock = new Date('2026-12-21T15:00:00.000Z');
    const { repository } = createInMemoryStateRepository();

    // Primera instancia: Groq recibe 429 con pausa de 30 s.
    const instanceA = createAssistantProviderChainService({
      entries: [GROQ_PRIMARY, OPENROUTER_BACKUP],
      stateRepository: repository,
      createModel: fakeLanguageModel,
      now: () => clock,
    });
    const first = await instanceA.executeCall(
      ({ entry }) => {
        if (entry.provider === 'groq') {
          return Promise.reject(httpError(429, { 'retry-after': '30' }));
        }
        return Promise.resolve({ value: 'backup' });
      },
      { allowTrainingProviders: true },
    );
    assert.equal(first.provider, 'openrouter');

    // Segunda instancia (simula reinicio de Render) a los +10 s: saltea Groq directo.
    clock = new Date('2026-12-21T15:00:10.000Z');
    const instanceB = createAssistantProviderChainService({
      entries: [GROQ_PRIMARY, OPENROUTER_BACKUP],
      stateRepository: repository,
      createModel: fakeLanguageModel,
      now: () => clock,
    });
    const secondCalls: string[] = [];
    const second = await instanceB.executeCall(
      ({ entry }) => {
        secondCalls.push(entry.key);
        return Promise.resolve({ value: 'still-backup' });
      },
      { allowTrainingProviders: true },
    );
    assert.deepEqual(secondCalls, [OPENROUTER_BACKUP.key]);
    assert.equal(second.attempts, 1);

    // A los +31 s la pausa venció: Groq vuelve a atender primero.
    clock = new Date('2026-12-21T15:00:31.000Z');
    const thirdCalls: string[] = [];
    const third = await instanceB.executeCall(({ entry }) => {
      thirdCalls.push(entry.key);
      return Promise.resolve({ value: 'groq-back' });
    });
    assert.deepEqual(thirdCalls, [GROQ_PRIMARY.key]);
    assert.equal(third.provider, 'groq');
  });

  it('rn31 y rn44 cambia por llamada al alcanzar el tope diario de tokens del primer proveedor', async () => {
    const now = new Date('2026-12-21T15:00:00.000Z');
    const { repository } = createInMemoryStateRepository();
    const tightGroq: AssistantProviderChainEntry = { ...GROQ_PRIMARY, dailyTokenLimit: 1_000 };

    const service = createAssistantProviderChainService({
      entries: [tightGroq, OPENROUTER_BACKUP],
      stateRepository: repository,
      createModel: fakeLanguageModel,
      now: () => now,
    });

    // Llamada 1 (comprensión/plan): consume 1.000 tokens en Groq.
    const planCall = await service.executeCall(
      () => Promise.resolve({ value: 'plan', usage: { totalTokens: 1_000 } }),
      { allowTrainingProviders: true },
    );
    assert.equal(planCall.provider, 'groq');

    // Llamada 2 (respuesta final): Groq alcanzó su tope diario, pasa directo a OpenRouter.
    const replyCall = await service.executeCall(
      () => Promise.resolve({ value: 'reply', usage: { totalTokens: 400 } }),
      { allowTrainingProviders: true },
    );
    assert.equal(replyCall.provider, 'openrouter');
    assert.equal(replyCall.attempts, 1);

    // Al agotar también OpenRouter, calcula Retry-After hasta la medianoche UTC.
    await repository.recordTokenUsage({
      providerKey: OPENROUTER_BACKUP.key,
      tokens: 50_000,
      now,
    });
    await assert.rejects(
      () =>
        service.executeCall(() => Promise.resolve({ value: 'no' }), {
          allowTrainingProviders: true,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AssistantProviderChainExhaustedError);
        assert.equal(error.retryAfterSeconds, 9 * 3_600);
        return true;
      },
    );
  });

  it('rn42 falla cerrado por defecto, filtra herramientas y tolera fallos de persistencia y usage inválido', async () => {
    const now = new Date('2026-12-21T15:00:00.000Z');
    const { repository } = createInMemoryStateRepository();
    const noToolsEntry: AssistantProviderChainEntry = {
      ...GROQ_PRIMARY,
      key: 'groq:no-tools',
      model: 'no-tools',
      capabilities: { tools: false, jsonMode: true },
    };
    const warnLogs: unknown[] = [];
    const createModelSpy = vi.fn(fakeLanguageModel);
    const service = createAssistantProviderChainService({
      entries: [noToolsEntry, OPENROUTER_BACKUP],
      stateRepository: {
        findByKeys: (keys) => repository.findByKeys(keys),
        recordPause: () => Promise.reject(new Error('db down')),
        recordTokenUsage: () => Promise.reject(new Error('db down')),
      },
      createModel: createModelSpy,
      logger: { info: () => {}, warn: (obj: unknown) => warnLogs.push(obj) },
      now: () => now,
    });

    // Con requireTools: true saltea `no-tools`; por defecto (allowTrainingProviders=false) también excluye OpenRouter.
    await assert.rejects(
      () => service.executeCall(() => Promise.resolve({ value: 'ok' }), { requireTools: true }),
      (error: unknown) => {
        assert.ok(error instanceof AssistantProviderChainExhaustedError);
        assert.equal(error.retryAfterSeconds, undefined);
        return true;
      },
    );

    // Con allowTrainingProviders: true cae en OpenRouter y reutiliza modelCache aunque falle recordTokenUsage.
    const first = await service.executeCall(
      () =>
        Promise.resolve({
          value: 'ok',
          usage: {
            totalTokens: Number.POSITIVE_INFINITY,
            promptTokens: -5,
            completionTokens: 12.6,
          },
        }),
      { requireTools: true, allowTrainingProviders: true },
    );
    assert.equal(first.tokensUsed, 13);
    const second = await service.executeCall(() => Promise.resolve({ value: 'cached' }), {
      requireTools: true,
      allowTrainingProviders: true,
    });
    assert.equal(second.value, 'cached');
    assert.equal(createModelSpy.mock.calls.length, 1);
    assert.deepEqual(warnLogs[0], {
      event: 'assistant.provider_usage_persist_failed',
      provider: 'openrouter',
      model: OPENROUTER_BACKUP.model,
      errorName: 'Error',
    });

    // Respeta AbortSignal ya cancelado antes de llamar al modelo.
    const aborted = new AbortController();
    aborted.abort(new Error('cancelado'));
    await assert.rejects(
      () => service.executeCall(() => Promise.resolve({ value: 'no' }), { signal: aborted.signal }),
      /cancelado/,
    );
  });

  it('rn42 filtra proveedores que entrenan con datos y capacidades de jsonMode en executeCall y hasAvailableProvider', async () => {
    const now = new Date('2026-12-21T15:00:00.000Z');
    const { repository } = createInMemoryStateRepository();
    const service = createAssistantProviderChainService({
      entries: [GROQ_PRIMARY, OPENROUTER_BACKUP],
      stateRepository: repository,
      createModel: fakeLanguageModel,
      now: () => now,
    });

    // Pausa Groq: con allowTrainingProviders: false no cae a OpenRouter (entrena con datos).
    await repository.recordPause({
      providerKey: GROQ_PRIMARY.key,
      pausedUntil: new Date(now.getTime() + 60_000),
      pauseReason: 'rate_limit_minute',
      now,
    });

    assert.equal(await service.hasAvailableProvider({ allowTrainingProviders: false }), false);
    assert.equal(
      await service.hasAvailableProvider({ requireJsonMode: true, allowTrainingProviders: true }),
      false,
    );
    assert.equal(
      await service.hasAvailableProvider({ requireTools: true, allowTrainingProviders: true }),
      true,
    );
    await assert.rejects(
      () =>
        service.executeCall(() => Promise.resolve({ value: 'no' }), {
          allowTrainingProviders: false,
        }),
      AssistantProviderChainExhaustedError,
    );
  });
});
