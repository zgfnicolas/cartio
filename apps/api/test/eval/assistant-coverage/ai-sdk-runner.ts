// Runner del eval de cobertura con AI SDK (#321). Es una prueba técnica: sirve para medir qué
// modelos usan bien las herramientas del asistente con `generateText`, sin planificar ni repreguntar
// (eso llega con #331 y #333). Se compara abstención y recomendación, no repreguntas.
import type { MerchantLocation } from '@cartio/shared';
import {
  generateText,
  hasToolCall,
  isStepCount,
  jsonSchema,
  NoObjectGeneratedError,
  Output,
  tool,
  type LanguageModel,
} from 'ai';
import { z } from 'zod';
import type { Db } from '../../../src/db/client.ts';
import {
  assistantModelAnswerSchema,
  type AssistantModelAnswer,
} from '../../../src/modules/assistant/assistant-answer.schema.ts';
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
  /**
   * `output`: respuesta con el formato de salida estructurada del proveedor (`Output.object`).
   * `tool`: la respuesta final es una herramienta `responder`, que cualquier modelo con herramientas
   * puede llamar aunque su proveedor no soporte `response_format`.
   */
  answerMode?: 'output' | 'tool';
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
  if (NoObjectGeneratedError.isInstance(error)) {
    // Lo que el modelo devolvió en lugar del objeto: sirve para saber si no soporta el formato.
    return {
      reason: error.name,
      detail: `finishReason=${error.finishReason} · texto=${(error.text ?? '').replaceAll(/\s+/g, ' ').slice(0, 300)}`,
    };
  }
  if (inner.statusCode === 429) {
    const retryAfter = Number(inner.responseHeaders?.['retry-after']);
    return {
      reason: 'provider_rate_limited',
      ...(inner.responseBody && {
        detail: inner.responseBody.replaceAll(/\s+/g, ' ').slice(0, 300),
      }),
      ...(Number.isFinite(retryAfter) && { retryAfterSeconds: retryAfter }),
    };
  }
  return {
    reason: `${inner.name ?? 'Error'}${inner.statusCode ? ` ${inner.statusCode}` : ''}`,
    // Solo el cuerpo de la respuesta del proveedor (su mensaje de error), nunca el pedido.
    ...(inner.responseBody && { detail: inner.responseBody.replaceAll(/\s+/g, ' ').slice(0, 400) }),
  };
}

function evalMaxRetries(): number {
  const value = Number(process.env['EVAL_MAX_RETRIES'] ?? 0);
  return Number.isInteger(value) && value >= 0 && value <= 6 ? value : 0;
}

const ANSWER_TOOL = 'responder';
const ANSWER_TOOL_INSTRUCTION = `

Cuando termines de buscar, respondé SIEMPRE llamando a la herramienta ${ANSWER_TOOL} con el JSON de la respuesta final; no escribas la respuesta como texto.`;

export function createAiSdkRunner(
  db: Db,
  { model, label, answerMode = 'output' }: SpikeOptions,
): AssistantRunner {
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
              relaxJsonSchema(z.toJSONSchema(definition.parameters, { io: 'input' })) as Parameters<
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
        const useTool = answerMode === 'tool';
        const result = await generateText({
          model,
          system: useTool
            ? `${ASSISTANT_SYSTEM_PROMPT}${ANSWER_TOOL_INSTRUCTION}`
            : ASSISTANT_SYSTEM_PROMPT,
          prompt: question.question,
          tools: useTool
            ? {
                ...aiTools,
                // Sin `execute`: llamarla termina el bucle y el servidor valida el argumento.
                [ANSWER_TOOL]: tool({
                  description: 'Entrega la respuesta final con las recomendaciones elegidas.',
                  inputSchema: jsonSchema(
                    relaxJsonSchema(
                      z.toJSONSchema(assistantModelAnswerSchema, { io: 'input' }),
                    ) as Parameters<typeof jsonSchema>[0],
                  ),
                }),
              }
            : aiTools,
          ...(!useTool && { output: Output.object({ schema: assistantModelAnswerSchema }) }),
          stopWhen: useTool
            ? [hasToolCall(ANSWER_TOOL), isStepCount(MAX_STEPS)]
            : isStepCount(MAX_STEPS),
          // La cadena de proveedores (#324) decide los reintentos: por defecto un 429 se informa tal cual.
          // EVAL_MAX_RETRIES > 0 deja que el SDK espere el `retry-after` del paso y siga, para medir el
          // modelo sin que el límite por minuto corte la pregunta (un bucle de 4 a 5 pasos supera los
          // 8.000 tokens por minuto de Groq gratis).
          maxRetries: evalMaxRetries(),
        });
        let answer: AssistantModelAnswer | undefined;
        if (useTool) {
          const call = result.steps
            .flatMap((step) => step.toolCalls)
            .find((toolCall) => toolCall.toolName === ANSWER_TOOL);
          const parsed = assistantModelAnswerSchema.safeParse(call?.input);
          if (!parsed.success) {
            return {
              outcome: 'error',
              cards: [],
              errorReason: call ? 'invalid_answer' : 'no_answer',
              firstStatusMs: undefined,
              totalMs: performance.now() - startedAt,
              modelCalls: result.steps.length,
              tokens: result.usage.totalTokens ?? 0,
              toolsUsed: [],
              retries: 0,
              diagnosis: `${label} · ${call ? 'la respuesta no cumple el esquema' : 'terminó sin llamar a responder'} · parada=${result.stoppedBy}`,
            };
          }
          answer = parsed.data;
        } else {
          answer = result.output;
        }
        const presentation = buildAssistantPresentation({
          question: question.question,
          answer,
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
