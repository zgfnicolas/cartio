// Runner del eval de cobertura con AI SDK (#321). Es una prueba técnica: sirve para medir qué
// modelos usan bien las herramientas del asistente con `generateText`, sin planificar ni repreguntar
// (eso llega con #331 y #333). Se compara abstención y recomendación, no repreguntas.
import type { MerchantLocation } from '@cartio/shared';
import { generateText, isStepCount, jsonSchema, Output, tool, type LanguageModel } from 'ai';
import { z } from 'zod';
import type { Db } from '../../../src/db/client.ts';
import { assistantModelAnswerSchema } from '../../../src/modules/assistant/assistant-answer.schema.ts';
import { ASSISTANT_SYSTEM_PROMPT } from '../../../src/modules/assistant/assistant-prompt.ts';
import { buildAssistantPresentation } from '../../../src/modules/assistant/assistant-response.service.ts';
import {
  ASSISTANT_TOOL_DEFINITIONS,
  type AssistantToolExecution,
} from '../../../src/modules/assistant/assistant-tools.ts';
import {
  createEvalTools,
  type AssistantRunner,
  type RunnerOutcome,
  type RunnerQuestion,
  type RunnerResult,
} from './harness.ts';

const MAX_STEPS = 6;

// Restricciones que Groq valida en su servidor: si el modelo las incumple, rechaza toda la llamada con
// un 400 `tool_use_failed` y el bucle no puede corregirse. El ejecutor del servidor valida igual con
// el esquema Zod completo y devuelve `invalid_arguments` al modelo, así que acá no se mandan.
const PROVIDER_VALIDATED_KEYS = new Set([
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'pattern',
  'format',
]);

/** Quita de un esquema JSON las restricciones de rango y formato, y deja tipos, enums y requeridos. */
export function relaxJsonSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(relaxJsonSchema);
  if (typeof node !== 'object' || node === null) return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !PROVIDER_VALIDATED_KEYS.has(key))
      .map(([key, value]) => [key, relaxJsonSchema(value)]),
  );
}

type SpikeOptions = {
  model: LanguageModel;
  /** Texto para el reporte: `proveedor/modelo`. */
  label: string;
};

function errorInfo(error: unknown): {
  reason: string;
  retryAfterSeconds?: number;
  detail?: string;
} {
  const candidate = error as {
    statusCode?: number;
    responseHeaders?: Record<string, string>;
    responseBody?: string;
    lastError?: unknown;
    name?: string;
    message?: string;
  };
  // `RetryError` envuelve el último error: se mira ese.
  const inner = (candidate.lastError ?? error) as typeof candidate;
  if (inner.statusCode === 429) {
    const retryAfter = Number(inner.responseHeaders?.['retry-after']);
    return {
      reason: 'provider_rate_limited',
      ...(Number.isFinite(retryAfter) && { retryAfterSeconds: retryAfter }),
    };
  }
  return {
    reason: `${inner.name ?? 'Error'}${inner.statusCode ? ` ${inner.statusCode}` : ''}`,
    // Solo el cuerpo de la respuesta del proveedor (su mensaje de error), nunca el pedido.
    ...(inner.responseBody && { detail: inner.responseBody.replaceAll(/\s+/g, ' ').slice(0, 400) }),
  };
}

export function createAiSdkRunner(db: Db, { model, label }: SpikeOptions): AssistantRunner {
  const tools = createEvalTools(db);

  return {
    async ask(question: RunnerQuestion): Promise<RunnerResult> {
      const startedAt = performance.now();
      const executions: AssistantToolExecution[] = [];
      const location: MerchantLocation | undefined = question.userLocation;

      // Una herramienta de AI SDK por definición actual, con el mismo esquema Zod y el mismo
      // ejecutor del servidor (valida de nuevo, aplica límites y devuelve errores cerrados).
      const aiTools = Object.fromEntries(
        ASSISTANT_TOOL_DEFINITIONS.map((definition) => [
          definition.name,
          tool({
            description: definition.description,
            inputSchema: jsonSchema(
              relaxJsonSchema(z.toJSONSchema(definition.parameters)) as Parameters<
                typeof jsonSchema
              >[0],
            ),
            execute: async (input: unknown) => {
              const execution = await tools.execute(definition.name, input, {
                ...(location && { location }),
              });
              executions.push(execution);
              return execution;
            },
          }),
        ]),
      );

      try {
        const result = await generateText({
          model,
          system: ASSISTANT_SYSTEM_PROMPT,
          prompt: question.question,
          tools: aiTools,
          output: Output.object({ schema: assistantModelAnswerSchema }),
          stopWhen: isStepCount(MAX_STEPS),
          // La cadena de proveedores (#324) decide los reintentos: acá un 429 se informa tal cual.
          maxRetries: 0,
        });
        const presentation = buildAssistantPresentation({
          question: question.question,
          answer: result.output,
          toolResults: executions,
        });
        const outcome: RunnerOutcome = presentation.event === 'reply' ? 'recommend' : 'abstain';
        return {
          outcome,
          cards: presentation.event === 'reply' ? presentation.data.recommendations : [],
          firstStatusMs: undefined,
          totalMs: performance.now() - startedAt,
          modelCalls: result.steps.length,
          tokens: result.usage.totalTokens ?? 0,
          toolsUsed: executions.flatMap((execution) => (execution.ok ? [execution.tool] : [])),
          retries: 0,
          diagnosis: `${label} · pasos=${result.steps.length} · parada=${result.stoppedBy} · herramientas=${executions.length}`,
        };
      } catch (error) {
        const info = errorInfo(error);
        return {
          outcome: 'error',
          cards: [],
          errorReason: info.reason,
          retryAfterSeconds: info.retryAfterSeconds,
          firstStatusMs: undefined,
          totalMs: performance.now() - startedAt,
          modelCalls: 0,
          tokens: 0,
          toolsUsed: [],
          retries: 0,
          diagnosis: `${label} · ${info.reason}${info.detail ? ` · ${info.detail}` : ''}`,
        };
      }
    },
  };
}
