import type { AssistantQueryRequest, AssistantStreamEvent } from '@cartio/shared';
import { assistantStreamEventSchema } from '@cartio/shared';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../../middlewares/problem.ts';
import { AssistantLoopError } from './assistant-loop.errors.ts';
import { AssistantQuotaError } from './assistant-quota.service.ts';
import type { AssistantRequestCallbacks, AssistantService } from './assistant.service.ts';
import { AssistantServiceError } from './assistant.service.ts';

const DEFAULT_HEARTBEAT_MS = 15_000;

type ControllerDependencies = {
  service: Pick<AssistantService, 'ask'>;
  heartbeatMs?: number;
  shutdownSignal?: AbortSignal;
};

type AssistantErrorData = Extract<AssistantStreamEvent, { event: 'error' }>['data'];

function asError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof AssistantQuotaError) {
    switch (error.reason) {
      case 'customer_unavailable':
        return new ApiError(403, 'forbidden', 'El Cliente ya no puede usar el asistente');
      case 'daily_limit':
        return new ApiError(
          429,
          'assistant_daily_limit',
          'Alcanzaste el límite diario del asistente',
          error.retryAfterSeconds,
        );
      case 'request_limit':
        return new ApiError(
          429,
          'assistant_request_limit',
          'Alcanzaste el máximo de pedidos de hoy al asistente',
          error.retryAfterSeconds,
        );
      case 'server_busy':
        return new ApiError(
          503,
          'assistant_server_busy',
          'El asistente llegó a su límite de hoy. Volvé a probar mañana',
          error.retryAfterSeconds,
        );
      case 'customer_token_limit':
        return new ApiError(
          429,
          'assistant_token_limit',
          'Alcanzaste el máximo de uso del asistente por hoy',
          error.retryAfterSeconds,
        );
      case 'minute_limit':
        return new ApiError(
          429,
          'assistant_minute_limit',
          'Hiciste varias consultas seguidas. Probá de nuevo más tarde',
          error.retryAfterSeconds,
        );
      case 'in_progress':
        return new ApiError(
          409,
          'assistant_query_in_progress',
          'Ya hay una consulta del asistente en curso',
          error.retryAfterSeconds,
        );
    }
  }
  if (error instanceof AssistantServiceError) {
    return new ApiError(
      503,
      'assistant_unavailable',
      'El asistente no está disponible ahora. Probá de nuevo más tarde',
      30,
    );
  }
  if (error instanceof AssistantLoopError) {
    switch (error.reason) {
      case 'cancelled':
        return new ApiError(499, 'assistant_cancelled', 'Se canceló la consulta');
      case 'shutting_down':
        return new ApiError(
          503,
          'assistant_shutting_down',
          'El asistente se está reiniciando. Probá de nuevo más tarde',
          30,
        );
      case 'deadline_exceeded':
        return new ApiError(
          504,
          'assistant_timeout',
          'La consulta tardó demasiado. Probá de nuevo',
        );
      case 'provider_rate_limited':
        return new ApiError(
          503,
          'assistant_provider_rate_limited',
          'El asistente está saturado. Probá de nuevo más tarde',
          error.retryAfterSeconds ?? 60,
        );
      case 'provider_chain_exhausted':
        return new ApiError(
          503,
          'assistant_server_busy',
          'El asistente llegó a su límite de hoy. Volvé a probar mañana',
          error.retryAfterSeconds ?? 60,
        );
      case 'provider_unavailable':
        return new ApiError(
          503,
          'assistant_unavailable',
          'El asistente no está disponible ahora',
          30,
        );
      case 'tool_unavailable':
        return new ApiError(
          503,
          'assistant_tool_unavailable',
          'No pudimos consultar Cartio ahora',
          30,
        );
      case 'context_too_large':
      case 'invalid_response':
        return new ApiError(
          502,
          'assistant_invalid_response',
          'No pudimos preparar una respuesta segura',
        );
    }
  }
  return new ApiError(500, 'internal_error', 'No pudimos completar la consulta');
}

function errorEventData(error: ApiError): AssistantErrorData {
  const status =
    error.status === 500 || error.status === 502 || error.status === 503 || error.status === 504
      ? error.status
      : undefined;
  if (status === undefined) {
    return {
      code: 'internal_error',
      message: 'No pudimos completar la consulta',
      status: 500,
    };
  }

  const code: AssistantErrorData['code'] =
    error.code === 'assistant_provider_rate_limited' ||
    error.code === 'assistant_server_busy' ||
    error.code === 'assistant_shutting_down' ||
    error.code === 'assistant_unavailable' ||
    error.code === 'assistant_timeout' ||
    error.code === 'assistant_invalid_response' ||
    error.code === 'assistant_tool_unavailable'
      ? error.code
      : 'internal_error';
  return {
    code,
    message: error.title,
    status,
    ...(error.retryAfterSeconds === undefined
      ? {}
      : { retryAfterSeconds: error.retryAfterSeconds }),
  };
}

function cancellationError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new AssistantLoopError('cancelled', { cause: signal.reason });
}

export function writeSseChunk(
  response: Response,
  chunk: string,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return Promise.reject(cancellationError(signal));
  if (response.destroyed) return Promise.reject(new AssistantLoopError('cancelled'));

  let accepted: boolean;
  try {
    accepted = response.write(chunk);
  } catch (error) {
    return Promise.reject(
      error instanceof Error
        ? error
        : new Error('No se pudo escribir el evento SSE', { cause: error }),
    );
  }
  if (accepted) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      response.off('drain', onDrain);
      signal.removeEventListener('abort', onAbort);
    };
    const onDrain = () => {
      cleanup();
      resolve();
    };
    const onAbort = () => {
      cleanup();
      reject(cancellationError(signal));
    };
    response.once('drain', onDrain);
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) onAbort();
  });
}

async function writeEvent(
  response: Response,
  event: Omit<AssistantStreamEvent, 'id'>,
  signal: AbortSignal,
): Promise<void> {
  const parsed = assistantStreamEventSchema.parse({ id: randomUUID(), ...event });
  const frame = [
    `id: ${parsed.id}`,
    `event: ${parsed.event}`,
    `data: ${JSON.stringify(parsed.data)}`,
    '',
    '',
  ].join('\n');
  await writeSseChunk(response, frame, signal);
}

function openStream(
  response: Response,
  signal: AbortSignal,
  heartbeatMs: number,
  onWriteError: () => void,
): ReturnType<typeof setInterval> {
  response.status(200);
  response.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });
  response.flushHeaders();
  let heartbeatPending = false;
  const heartbeat = setInterval(() => {
    if (heartbeatPending || signal.aborted || response.destroyed || response.writableEnded) return;
    heartbeatPending = true;
    void writeSseChunk(response, ': keep-alive\n\n', signal)
      .catch(onWriteError)
      .finally(() => {
        heartbeatPending = false;
      });
  }, heartbeatMs);
  heartbeat.unref();
  return heartbeat;
}

function logResult(request: Request, result: Awaited<ReturnType<AssistantService['ask']>>): void {
  const { presentation, metrics } = result;
  if (presentation.event === 'abstention') {
    request.log?.info(
      {
        event: 'assistant.no_results',
        tools: metrics.toolsUsed,
        results: metrics.resultCount,
        rounds: metrics.rounds,
        durationMs: metrics.durationMs,
        planCacheStatus: metrics.planCacheStatus,
      },
      'El asistente se abstuvo',
    );
    return;
  }
  if (presentation.event === 'clarification') {
    request.log?.info(
      {
        event: 'assistant.clarified',
        dimension: presentation.data.dimension,
        durationMs: metrics.durationMs,
        planCacheStatus: metrics.planCacheStatus,
      },
      'El asistente repreguntó',
    );
    return;
  }
  request.log?.info(
    {
      event: 'assistant.responded',
      tools: metrics.toolsUsed,
      results: metrics.resultCount,
      rounds: metrics.rounds,
      durationMs: metrics.durationMs,
      promptTokens: metrics.promptTokens,
      completionTokens: metrics.completionTokens,
      planCacheStatus: metrics.planCacheStatus,
    },
    'El asistente respondió con evidencia',
  );
}

export function createAssistantController({
  service,
  heartbeatMs = DEFAULT_HEARTBEAT_MS,
  shutdownSignal,
}: ControllerDependencies) {
  return async function handleQuery(
    customerId: string,
    input: AssistantQueryRequest,
    response: Response,
    request: Request,
  ): Promise<void> {
    const clientAbort = new AbortController();
    const writeAbort = new AbortController();
    const onResponseClosed = () => {
      if (!response.writableFinished) {
        clientAbort.abort(new AssistantLoopError('cancelled'));
        writeAbort.abort(new AssistantLoopError('cancelled'));
      }
    };
    const onShutdown = () => {
      clientAbort.abort(new AssistantLoopError('shutting_down'));
    };
    response.once('close', onResponseClosed);
    shutdownSignal?.addEventListener('abort', onShutdown, { once: true });
    if (shutdownSignal?.aborted) onShutdown();

    let streamOpened = false;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const abortForWriteFailure = () => {
      clientAbort.abort(new AssistantLoopError('cancelled'));
      writeAbort.abort(new AssistantLoopError('cancelled'));
    };
    const callbacks: AssistantRequestCallbacks = {
      signal: clientAbort.signal,
      onProgress: async (phase, detail) => {
        if (!streamOpened) {
          heartbeat = openStream(response, writeAbort.signal, heartbeatMs, abortForWriteFailure);
          streamOpened = true;
        }
        await writeEvent(
          response,
          { event: 'status', data: detail ? { phase, tool: detail.tool } : { phase } },
          writeAbort.signal,
        );
      },
    };

    try {
      const result = await service.ask(customerId, input, callbacks);
      if (!streamOpened) {
        heartbeat = openStream(response, writeAbort.signal, heartbeatMs, abortForWriteFailure);
        streamOpened = true;
      }
      await writeEvent(
        response,
        { event: result.presentation.event, data: result.presentation.data },
        writeAbort.signal,
      );
      if (!response.destroyed && !response.writableEnded) response.end();
      logResult(request, result);
    } catch (error) {
      if (error instanceof AssistantLoopError && error.reason === 'cancelled') {
        if (!response.destroyed && !response.writableEnded) response.end();
        return;
      }
      const mapped = asError(error);
      if (!streamOpened) throw mapped;

      const fields = {
        event: 'assistant.failed',
        code: mapped.code,
        status: mapped.status,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      };
      if (mapped.status === 500) {
        request.log?.error(fields, 'Falló la consulta del asistente');
      } else if (mapped.status >= 500) {
        request.log?.warn(fields, 'Falló la consulta del asistente');
      }
      try {
        await writeEvent(
          response,
          { event: 'error', data: errorEventData(mapped) },
          writeAbort.signal,
        );
        if (!response.destroyed && !response.writableEnded) response.end();
      } catch {
        abortForWriteFailure();
      }
    } finally {
      if (heartbeat) clearInterval(heartbeat);
      response.off('close', onResponseClosed);
      shutdownSignal?.removeEventListener('abort', onShutdown);
    }
  };
}
