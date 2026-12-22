import type { LanguageModel } from 'ai';
import type { Logger } from 'pino';
import type {
  AssistantProviderChainEntry,
  AssistantProviderId,
} from '../../config/assistant-provider-chain.config.ts';
import {
  classifyProviderError,
  isProviderAvailable,
  MAX_DAILY_PAUSE_MS,
  nextUtcMidnight,
} from './assistant-provider-chain.rules.ts';
import { AssistantProviderChainExhaustedError } from './assistant-loop.errors.ts';
import type { AssistantProviderStateRepository } from './assistant-provider-state.repository.ts';
import {
  createProviderLanguageModel,
  getProviderRegistryEntry,
} from './assistant-providers.registry.ts';

export { AssistantProviderChainExhaustedError };

export type AssistantProviderCallOptions = {
  requireTools?: boolean | undefined;
  requireJsonMode?: boolean | undefined;
  /** Si es `false` (con historial o memorias, RN-42), omite proveedores que entrenan con datos. */
  allowTrainingProviders?: boolean | undefined;
  signal?: AbortSignal | undefined;
};

export type AssistantProviderCallOutcome<T> = {
  value: T;
  usage?:
    | {
        promptTokens?: number | undefined;
        completionTokens?: number | undefined;
        totalTokens?: number | undefined;
      }
    | undefined;
};

export type AssistantProviderCallResult<T> = {
  value: T;
  provider: AssistantProviderId;
  model: string;
  providerKey: string;
  tokensUsed: number;
  latencyMs: number;
  attempts: number;
};

export type AssistantProviderChainServiceDeps = {
  entries: readonly AssistantProviderChainEntry[];
  stateRepository: Pick<
    AssistantProviderStateRepository,
    'findByKeys' | 'recordPause' | 'recordTokenUsage'
  >;
  createModel?: ((entry: AssistantProviderChainEntry) => Promise<LanguageModel>) | undefined;
  logger?: Pick<Logger, 'info' | 'warn'> | undefined;
  now?: (() => Date) | undefined;
};

function filterEligibleEntries(
  entries: readonly AssistantProviderChainEntry[],
  options: AssistantProviderCallOptions,
): readonly AssistantProviderChainEntry[] {
  const allowTraining = options.allowTrainingProviders ?? false;
  return entries.filter((entry) => {
    if (options.requireTools && !entry.capabilities.tools) return false;
    if (options.requireJsonMode && !entry.capabilities.jsonMode) return false;
    if (!allowTraining && getProviderRegistryEntry(entry.provider).trainsOnData) return false;
    return true;
  });
}

const MAX_POSTGRES_INTEGER = 2_147_483_647;
const MAX_RETRY_AFTER_SECONDS = Math.ceil(MAX_DAILY_PAUSE_MS / 1_000);

function resolveUsageTokens(usage: AssistantProviderCallOutcome<unknown>['usage']): number {
  if (!usage) return 0;
  if (
    typeof usage.totalTokens === 'number' &&
    Number.isFinite(usage.totalTokens) &&
    usage.totalTokens >= 0
  ) {
    return Math.min(MAX_POSTGRES_INTEGER, Math.round(usage.totalTokens));
  }
  const prompt =
    typeof usage.promptTokens === 'number' &&
    Number.isFinite(usage.promptTokens) &&
    usage.promptTokens > 0
      ? usage.promptTokens
      : 0;
  const completion =
    typeof usage.completionTokens === 'number' &&
    Number.isFinite(usage.completionTokens) &&
    usage.completionTokens > 0
      ? usage.completionTokens
      : 0;
  return Math.min(MAX_POSTGRES_INTEGER, Math.round(prompt + completion));
}

function computeRetryAfterSeconds(
  earliestPauseEndMs: number | undefined,
  nowMs: number,
): number | undefined {
  if (
    earliestPauseEndMs === undefined ||
    !Number.isFinite(earliestPauseEndMs) ||
    earliestPauseEndMs <= nowMs
  ) {
    return undefined;
  }
  return Math.min(
    MAX_RETRY_AFTER_SECONDS,
    Math.max(1, Math.ceil((earliestPauseEndMs - nowMs) / 1_000)),
  );
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  const aborted = new Error('Operación cancelada');
  aborted.name = 'AbortError';
  throw aborted;
}

/**
 * Orquesta llamadas individuales al LLM recorriendo los proveedores configurados en orden (`RN-44`, `RN-31`).
 * El cambio ocurre por llamada: ante 429 o 5xx/timeout persiste la pausa en base y continúa con el siguiente;
 * ante 400 o error de validación no cambia de proveedor.
 */
export function createAssistantProviderChainService({
  entries,
  stateRepository,
  createModel = createProviderLanguageModel,
  logger,
  now = () => new Date(),
}: AssistantProviderChainServiceDeps) {
  const modelCache = new Map<string, LanguageModel>();

  async function resolveModel(entry: AssistantProviderChainEntry): Promise<LanguageModel> {
    const cached = modelCache.get(entry.key);
    if (cached) return cached;
    const model = await createModel(entry);
    modelCache.set(entry.key, model);
    return model;
  }

  return {
    async hasAvailableProvider(options: AssistantProviderCallOptions = {}): Promise<boolean> {
      const eligible = filterEligibleEntries(entries, options);
      if (eligible.length === 0) return false;
      const states = await stateRepository.findByKeys(eligible.map((entry) => entry.key));
      const instant = now();
      return eligible.some((entry) =>
        isProviderAvailable(states.get(entry.key), entry.dailyTokenLimit, instant),
      );
    },

    async executeCall<T>(
      call: (context: {
        model: LanguageModel;
        entry: AssistantProviderChainEntry;
      }) => Promise<AssistantProviderCallOutcome<T>>,
      options: AssistantProviderCallOptions = {},
    ): Promise<AssistantProviderCallResult<T>> {
      throwIfAborted(options.signal);

      const eligible = filterEligibleEntries(entries, options);
      if (eligible.length === 0) {
        throw new AssistantProviderChainExhaustedError();
      }

      const states = await stateRepository.findByKeys(eligible.map((entry) => entry.key));
      let earliestPauseEndMs: number | undefined;
      let attempts = 0;

      const trackPause = (pausedUntil: Date | null) => {
        if (!pausedUntil) return;
        const ms = pausedUntil.getTime();
        earliestPauseEndMs =
          earliestPauseEndMs === undefined ? ms : Math.min(earliestPauseEndMs, ms);
      };

      for (const entry of eligible) {
        throwIfAborted(options.signal);
        const attemptStart = now();
        const currentState = states.get(entry.key);

        if (!isProviderAvailable(currentState, entry.dailyTokenLimit, attemptStart)) {
          const pauseEnd =
            currentState?.pausedUntil && currentState.pausedUntil > attemptStart
              ? currentState.pausedUntil
              : nextUtcMidnight(attemptStart);
          trackPause(pauseEnd);
          continue;
        }

        attempts += 1;
        const startedAtMs = attemptStart.getTime();

        try {
          const model = await resolveModel(entry);
          const outcome = await call({ model, entry });
          const finishedAt = now();
          const latencyMs = Math.max(0, finishedAt.getTime() - startedAtMs);
          const tokensUsed = resolveUsageTokens(outcome.usage);

          if (tokensUsed > 0) {
            try {
              await stateRepository.recordTokenUsage({
                providerKey: entry.key,
                tokens: tokensUsed,
                now: finishedAt,
              });
            } catch (error) {
              logger?.warn(
                {
                  event: 'assistant.provider_usage_persist_failed',
                  provider: entry.provider,
                  model: entry.model,
                  errorName: error instanceof Error ? error.name : 'UnknownError',
                },
                'No se pudo registrar el consumo diario del proveedor',
              );
            }
          }

          logger?.info(
            {
              event: 'assistant.provider_call',
              provider: entry.provider,
              model: entry.model,
              tokens: tokensUsed,
              latencyMs,
              attempts,
            },
            'Llamada al proveedor del asistente completada',
          );

          return {
            value: outcome.value,
            provider: entry.provider,
            model: entry.model,
            providerKey: entry.key,
            tokensUsed,
            latencyMs,
            attempts,
          };
        } catch (error) {
          const failedAt = now();
          const latencyMs = Math.max(0, failedAt.getTime() - startedAtMs);
          const classification = classifyProviderError(error, failedAt);

          if (classification.action === 'fail') {
            throw error;
          }

          trackPause(classification.pausedUntil);

          try {
            await stateRepository.recordPause({
              providerKey: entry.key,
              pausedUntil: classification.pausedUntil,
              pauseReason: classification.pauseReason,
              now: failedAt,
            });
          } catch (persistError) {
            logger?.warn(
              {
                event: 'assistant.provider_pause_persist_failed',
                provider: entry.provider,
                model: entry.model,
                errorName: persistError instanceof Error ? persistError.name : 'UnknownError',
              },
              'No se pudo persistir la pausa del proveedor',
            );
          }

          logger?.warn(
            {
              event: 'assistant.provider_switched',
              provider: entry.provider,
              model: entry.model,
              pauseReason: classification.pauseReason,
              pausedUntil: classification.pausedUntil.toISOString(),
              latencyMs,
            },
            'Proveedor del asistente pausado; pasando al siguiente',
          );
        }
      }

      throw new AssistantProviderChainExhaustedError({
        retryAfterSeconds: computeRetryAfterSeconds(earliestPauseEndMs, now().getTime()),
      });
    },
  };
}

export type AssistantProviderChainService = ReturnType<typeof createAssistantProviderChainService>;
