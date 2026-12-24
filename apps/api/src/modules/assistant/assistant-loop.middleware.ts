import { wrapLanguageModel, type LanguageModel } from 'ai';
import type { AssistantDeadline } from './assistant-loop.deadline.ts';
import { raceWithAssistantDeadline } from './assistant-loop.deadline.ts';
import {
  AssistantLoopError,
  AssistantProviderError,
  toProviderError,
  unwrapAssistantError,
} from './assistant-loop.errors.ts';
import { MIN_FALLBACK_BUDGET_MS, PROVIDER_TIMEOUT_MS } from './assistant-loop.rules.ts';
import type { AssistantModel, AssistantModels } from './assistant-model.ts';
import type { AssistantProviderChainService } from './assistant-provider-chain.service.ts';

type CallOptions = Parameters<AssistantModel['doGenerate']>[0];
type ChainLanguageModel = Extract<LanguageModel, { specificationVersion: 'v4' }>;

/**
 * Modelo de una consulta (#323): aplica a cada llamada al proveedor el tope de 8 s dentro del plazo
 * total y el respaldo de modelo. Una instancia por consulta, porque recuerda si ya usó el respaldo.
 *
 * Reproduce lo que hacía `complete()` del bucle anterior: ante un fallo transitorio del modelo
 * principal, con más de 500 ms de plazo, **un** reintento con el modelo de respaldo, y desde ahí el
 * resto de la consulta usa ese modelo. Un 429 no cambia de modelo ni se reintenta.
 */
export function createLoopModel({
  models,
  deadline,
  providerTimeoutMs = PROVIDER_TIMEOUT_MS,
}: {
  models: AssistantModels;
  deadline: AssistantDeadline;
  /** Tope por llamada al proveedor; se inyecta solo en los tests. */
  providerTimeoutMs?: number;
}) {
  let fallbackUsed = false;

  async function callProvider(target: AssistantModel, params: CallOptions) {
    deadline.assertActive();
    const timeoutMs = Math.min(providerTimeoutMs, deadline.remainingMs());
    if (timeoutMs <= 0) throw new AssistantLoopError('deadline_exceeded');
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signals = [deadline.signal, timeoutSignal];
    if (params.abortSignal) signals.push(params.abortSignal);
    try {
      return await raceWithAssistantDeadline(
        Promise.resolve(target.doGenerate({ ...params, abortSignal: AbortSignal.any(signals) })),
        deadline,
      );
    } catch (error) {
      deadline.assertActive();
      const inner = unwrapAssistantError(error);
      if (inner instanceof AssistantLoopError) throw inner;
      // El tope de 8 s por llamada es un fallo transitorio, como el timeout del cliente anterior.
      if (timeoutSignal.aborted) throw new AssistantProviderError('transient', { cause: error });
      throw toProviderError(error);
    }
  }

  return wrapLanguageModel({
    model: models.primary,
    middleware: {
      specificationVersion: 'v4',
      async wrapGenerate({ params }) {
        if (fallbackUsed) return callProvider(models.fallback, params);
        try {
          return await callProvider(models.primary, params);
        } catch (error) {
          if (
            error instanceof AssistantProviderError &&
            error.reason === 'transient' &&
            deadline.remainingMs() > MIN_FALLBACK_BUDGET_MS
          ) {
            fallbackUsed = true;
            return callProvider(models.fallback, params);
          }
          throw error;
        }
      },
    },
  });
}

/**
 * Adapta `AssistantProviderChainService` como `LanguageModel` de AI SDK (#324, RN-44):
 * selecciona un proveedor por cada llamada al modelo respetando herramientas, JSON mode, privacidad
 * (`allowTrainingProviders`) y un tope por intento acotado al plazo restante.
 */
export function createChainLoopModel({
  providerChain,
  deadline,
  allowTrainingProviders = false,
  providerTimeoutMs = PROVIDER_TIMEOUT_MS,
}: {
  providerChain: Pick<AssistantProviderChainService, 'executeCall'>;
  deadline: AssistantDeadline;
  // Una función se evalúa en cada intento: sirve cuando la privacidad cambia durante la consulta (#334).
  allowTrainingProviders?: boolean | (() => boolean) | undefined;
  providerTimeoutMs?: number;
}): ChainLanguageModel {
  return {
    specificationVersion: 'v4',
    provider: 'assistant-provider-chain',
    modelId: 'chain',
    supportedUrls: {},
    async doGenerate(params) {
      deadline.assertActive();
      const result = await providerChain.executeCall(
        async ({ model, entry }) => {
          if (typeof model === 'string' || model.specificationVersion !== 'v4') {
            throw new Error('Modelo de la cadena inválido');
          }
          deadline.assertActive();
          const timeoutMs = Math.min(providerTimeoutMs, deadline.remainingMs());
          if (timeoutMs <= 0) throw new AssistantLoopError('deadline_exceeded');
          const timeoutSignal = AbortSignal.timeout(timeoutMs);
          const signals = [deadline.signal, timeoutSignal];
          if (params.abortSignal) signals.push(params.abortSignal);
          const forwardedParams =
            params.responseFormat?.type === 'json' && !entry.capabilities.jsonMode
              ? { ...params, responseFormat: { type: 'text' as const } }
              : params;

          try {
            const generated = await raceWithAssistantDeadline(
              Promise.resolve(
                model.doGenerate({
                  ...forwardedParams,
                  abortSignal: AbortSignal.any(signals),
                }),
              ),
              deadline,
            );
            return {
              value: generated,
              usage: {
                promptTokens: generated.usage.inputTokens.total,
                completionTokens: generated.usage.outputTokens.total,
              },
            };
          } catch (error) {
            deadline.assertActive();
            const inner = unwrapAssistantError(error);
            if (inner instanceof AssistantLoopError) throw inner;
            if (timeoutSignal.aborted) {
              const timeoutError = new Error('Tiempo agotado con el proveedor del asistente', {
                cause: error,
              });
              timeoutError.name = 'TimeoutError';
              throw timeoutError;
            }
            throw error;
          }
        },
        {
          requireTools: Boolean(params.tools?.length),
          requireJsonMode: false,
          allowTrainingProviders:
            typeof allowTrainingProviders === 'function'
              ? allowTrainingProviders()
              : allowTrainingProviders,
          signal: deadline.signal,
        },
      );
      return result.value;
    },
    doStream() {
      return Promise.reject(new Error('El bucle del asistente solo usa doGenerate'));
    },
  };
}
