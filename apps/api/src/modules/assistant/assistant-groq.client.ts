import OpenAI, { APIConnectionError, APIError } from 'openai';
import type { Env } from '../../config/env.ts';
import type { AssistantCompletionClient } from './assistant-loop.service.ts';
import { AssistantProviderError } from './assistant-loop.errors.ts';

function mapOpenAiError(error: unknown): AssistantProviderError {
  if (error instanceof APIError && error.status === 429) {
    const headers: unknown = error.headers;
    const retryAfter = retryAfterSeconds(headers);
    return new AssistantProviderError('rate_limited', {
      ...(retryAfter === undefined ? {} : { retryAfterSeconds: retryAfter }),
      cause: error,
    });
  }
  if (
    error instanceof APIConnectionError ||
    (error instanceof APIError &&
      (error.status === 408 ||
        error.status === 409 ||
        error.status >= 500 ||
        // Groq rechaza con 400 una llamada a herramienta mal generada por el modelo; otra
        // generación, con el modelo de respaldo, puede salir bien (#256). json_validate_failed es
        // una respuesta JSON cortada o inválida, p. ej. sin tokens para terminar de escribirla (#260).
        (error.status === 400 &&
          (error.code === 'tool_use_failed' || error.code === 'json_validate_failed'))))
  ) {
    return new AssistantProviderError('transient', { cause: error });
  }
  return new AssistantProviderError('unavailable', { cause: error });
}

function retryAfterSeconds(headers: unknown): number | undefined {
  if (!(headers instanceof Headers)) return undefined;
  const raw = headers.get('retry-after');
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return Math.min(300, Math.ceil(seconds));
}

export function createGroqCompletionClient(
  env: Pick<Env, 'LLM_API_KEY' | 'LLM_BASE_URL'>,
): AssistantCompletionClient | null {
  if (!env.LLM_API_KEY) return null;

  const client = new OpenAI({
    apiKey: env.LLM_API_KEY,
    baseURL: env.LLM_BASE_URL,
    maxRetries: 0,
  });

  return {
    async createChatCompletion(request, options) {
      let response: OpenAI.Chat.Completions.ChatCompletion;
      try {
        response = await client.chat.completions.create(
          {
            model: request.model,
            messages: request.messages,
            max_completion_tokens: request.maxCompletionTokens,
            ...(request.tools === undefined
              ? {}
              : {
                  tools: request.tools,
                  parallel_tool_calls: request.parallelToolCalls ?? false,
                }),
            ...(request.toolChoice === undefined ? {} : { tool_choice: request.toolChoice }),
            ...(request.responseFormat === undefined
              ? {}
              : { response_format: request.responseFormat }),
            ...(request.reasoningEffort === undefined
              ? {}
              : { reasoning_effort: request.reasoningEffort }),
            temperature: 0,
          },
          { signal: options.signal, timeout: options.timeout, maxRetries: 0 },
        );
      } catch (error) {
        throw mapOpenAiError(error);
      }
      const message = response.choices[0]?.message;

      return {
        message: {
          content: typeof message?.content === 'string' ? message.content : null,
          toolCalls:
            message?.tool_calls?.flatMap((call) =>
              call.type === 'function'
                ? [
                    {
                      id: call.id,
                      name: call.function.name,
                      arguments: call.function.arguments,
                    },
                  ]
                : [{ id: call.id, name: '', arguments: '' }],
            ) ?? [],
        },
        ...(response.usage === undefined || response.usage === null
          ? {}
          : {
              usage: {
                promptTokens: response.usage.prompt_tokens,
                completionTokens: response.usage.completion_tokens,
              },
            }),
      };
    },
  };
}
