// Adaptador de pruebas del bucle del asistente (#323): arma los modelos de AI SDK a partir de un
// "cliente" falso que habla en términos simples (pedido y respuesta de chat). Así los tests siguen
// afirmando sobre lo que se le manda al proveedor sin depender del formato interno de AI SDK.
import { MockLanguageModelV4 } from 'ai/test';
import type { AssistantModels } from '../../src/modules/assistant/assistant-model.ts';

type LanguageModelV4CallOptions = Parameters<MockLanguageModelV4['doGenerate']>[0];
type LanguageModelV4GenerateResult = Awaited<ReturnType<MockLanguageModelV4['doGenerate']>>;

export type AssistantCompletionRequest = {
  model: string;
  messages: Array<
    | { role: 'system' | 'user'; content: string }
    | {
        role: 'assistant';
        content: string | null;
        tool_calls?: Array<{
          id: string;
          type: 'function';
          function: { name: string; arguments: string };
        }>;
      }
    | { role: 'tool'; tool_call_id: string; content: string }
  >;
  maxCompletionTokens: number;
  tools?: Array<{
    type: 'function';
    function: { name: string; description: string | undefined; parameters: unknown };
  }>;
  toolChoice?: string;
  parallelToolCalls?: boolean;
  responseFormat?: { type: 'json_object' };
  reasoningEffort?: string;
  temperature?: number;
};

export type AssistantCompletionResponse = {
  message: {
    content: string | null;
    toolCalls: Array<{ id: string; name: string; arguments: string }>;
  };
  usage?: { promptTokens: number; completionTokens: number };
};

export type AssistantCompletionClient = {
  createChatCompletion: (
    request: AssistantCompletionRequest,
    options: { signal: AbortSignal; timeout: number; maxRetries: 0 },
  ) => Promise<AssistantCompletionResponse>;
};

function toRequest(model: string, options: LanguageModelV4CallOptions): AssistantCompletionRequest {
  const messages: AssistantCompletionRequest['messages'] = [];
  for (const message of options.prompt) {
    if (message.role === 'system') {
      messages.push({ role: 'system', content: message.content });
    } else if (message.role === 'user') {
      messages.push({
        role: 'user',
        content: message.content
          .flatMap((part) => (part.type === 'text' ? [part.text] : []))
          .join(''),
      });
    } else if (message.role === 'assistant') {
      const text = message.content.flatMap((part) => (part.type === 'text' ? [part.text] : []));
      const calls = message.content.flatMap((part) =>
        part.type === 'tool-call'
          ? [
              {
                id: part.toolCallId,
                type: 'function' as const,
                function: {
                  name: part.toolName,
                  arguments:
                    typeof part.input === 'string' ? part.input : JSON.stringify(part.input),
                },
              },
            ]
          : [],
      );
      messages.push({
        role: 'assistant',
        content: text.length > 0 ? text.join('') : null,
        ...(calls.length > 0 ? { tool_calls: calls } : {}),
      });
    } else {
      for (const part of message.content) {
        if (part.type !== 'tool-result') continue;
        const output = part.output;
        messages.push({
          role: 'tool',
          tool_call_id: part.toolCallId,
          content: JSON.stringify(
            'value' in output
              ? output.value
              : (() => {
                  throw new Error(`El adaptador no soporta la salida ${output.type}`);
                })(),
          ),
        });
      }
    }
  }
  const groq = (options.providerOptions?.['groq'] ?? {}) as {
    reasoningEffort?: string;
    parallelToolCalls?: boolean;
  };
  const functionTools = (options.tools ?? []).flatMap((tool) =>
    tool.type === 'function'
      ? [
          {
            type: 'function' as const,
            function: {
              name: tool.name,
              description: tool.description,
              parameters: tool.inputSchema,
            },
          },
        ]
      : [],
  );
  return {
    model,
    messages,
    maxCompletionTokens: options.maxOutputTokens ?? 0,
    ...(functionTools.length > 0 ? { tools: functionTools } : {}),
    ...(functionTools.length > 0 && options.toolChoice
      ? { toolChoice: options.toolChoice.type }
      : {}),
    ...(groq.parallelToolCalls === undefined ? {} : { parallelToolCalls: groq.parallelToolCalls }),
    ...(options.responseFormat?.type === 'json'
      ? { responseFormat: { type: 'json_object' as const } }
      : {}),
    ...(groq.reasoningEffort === undefined ? {} : { reasoningEffort: groq.reasoningEffort }),
    ...(options.temperature === undefined ? {} : { temperature: options.temperature }),
  };
}

function toResult(response: AssistantCompletionResponse): LanguageModelV4GenerateResult {
  const calls = response.message.toolCalls;
  return {
    content: [
      ...(response.message.content === null
        ? []
        : [{ type: 'text' as const, text: response.message.content }]),
      ...calls.map((call) => ({
        type: 'tool-call' as const,
        toolCallId: call.id,
        toolName: call.name,
        input: call.arguments,
      })),
    ],
    finishReason: { unified: calls.length > 0 ? 'tool-calls' : 'stop', raw: undefined },
    usage: {
      inputTokens: {
        total: response.usage?.promptTokens,
        noCache: response.usage?.promptTokens,
        cacheRead: undefined,
        cacheWrite: undefined,
      },
      outputTokens: {
        total: response.usage?.completionTokens,
        text: response.usage?.completionTokens,
        reasoning: undefined,
      },
    },
    warnings: [],
  };
}

export function modelsFromClient(
  client: AssistantCompletionClient,
  ids: { primary: string; fallback: string } = {
    primary: 'openai/gpt-oss-120b',
    fallback: 'openai/gpt-oss-20b',
  },
): AssistantModels {
  const build = (modelId: string) =>
    new MockLanguageModelV4({
      modelId,
      doGenerate: async (options) =>
        toResult(
          await client.createChatCompletion(toRequest(modelId, options), {
            signal: options.abortSignal ?? new AbortController().signal,
            timeout: 8_000,
            maxRetries: 0,
          }),
        ),
    });
  return {
    primary: build(ids.primary),
    fallback: build(ids.fallback),
  };
}
