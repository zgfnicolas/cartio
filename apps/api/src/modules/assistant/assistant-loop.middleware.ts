import { wrapLanguageModel } from 'ai';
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

type CallOptions = Parameters<AssistantModel['doGenerate']>[0];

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
