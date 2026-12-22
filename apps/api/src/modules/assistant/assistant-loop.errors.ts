import { APICallError } from 'ai';

export class AssistantProviderChainExhaustedError extends Error {
  readonly reason = 'provider_chain_exhausted' as const;
  readonly retryAfterSeconds: number | undefined;

  constructor(options: { retryAfterSeconds?: number | undefined } = {}) {
    super('No hay proveedores disponibles en la cadena del asistente');
    this.name = 'AssistantProviderChainExhaustedError';
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export type AssistantLoopFailure =
  | 'cancelled'
  | 'shutting_down'
  | 'deadline_exceeded'
  | 'context_too_large'
  | 'provider_rate_limited'
  | 'provider_chain_exhausted'
  | 'provider_unavailable'
  | 'tool_unavailable'
  | 'invalid_response';

export type AssistantProviderFailure = 'rate_limited' | 'transient' | 'unavailable';

export class AssistantLoopError extends Error {
  readonly reason: AssistantLoopFailure;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    reason: AssistantLoopFailure,
    options: { retryAfterSeconds?: number; cause?: unknown } = {},
  ) {
    super(reason, { cause: options.cause });
    this.name = 'AssistantLoopError';
    this.reason = reason;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export class AssistantProviderError extends Error {
  readonly reason: AssistantProviderFailure;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    reason: AssistantProviderFailure,
    options: { retryAfterSeconds?: number; cause?: unknown } = {},
  ) {
    super(reason, { cause: options.cause });
    this.name = 'AssistantProviderError';
    this.reason = reason;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export function mapProviderError(error: unknown): AssistantLoopError {
  const inner = unwrapAssistantError(error);
  if (inner instanceof AssistantLoopError) return inner;
  if (inner instanceof AssistantProviderChainExhaustedError) {
    return new AssistantLoopError('provider_chain_exhausted', {
      ...(inner.retryAfterSeconds === undefined
        ? {}
        : { retryAfterSeconds: inner.retryAfterSeconds }),
      cause: inner,
    });
  }
  const provider = inner instanceof AssistantProviderError ? inner : toProviderError(inner);
  if (provider.reason === 'rate_limited') {
    return new AssistantLoopError('provider_rate_limited', {
      ...(provider.retryAfterSeconds === undefined
        ? {}
        : { retryAfterSeconds: provider.retryAfterSeconds }),
      cause: provider,
    });
  }
  return new AssistantLoopError('provider_unavailable', { cause: provider });
}

// AI SDK envuelve los errores (`RetryError.lastError`, `cause`): se busca el nuestro adentro para no
// perder una cancelación, un plazo vencido o un error de proveedor ya clasificado.
export function unwrapAssistantError(error: unknown): unknown {
  let current: unknown = error;
  for (let depth = 0; depth < 4; depth += 1) {
    if (
      current instanceof AssistantLoopError ||
      current instanceof AssistantProviderError ||
      current instanceof AssistantProviderChainExhaustedError
    ) {
      return current;
    }
    if (typeof current !== 'object' || current === null) return error;
    const next: unknown =
      'lastError' in current && current.lastError !== undefined
        ? current.lastError
        : (current as { cause?: unknown }).cause;
    if (next === undefined) return error;
    current = next;
  }
  return error;
}

function retryAfterSeconds(headers: Record<string, string> | undefined): number | undefined {
  if (!headers) return undefined;
  const entry = Object.entries(headers).find(([name]) => name.toLowerCase() === 'retry-after');
  if (!entry) return undefined;
  const seconds = Number(entry[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return Math.min(300, Math.ceil(seconds));
}

// El esquema de errores de @ai-sdk/groq solo conserva `message` y `type`: el `code` hay que leerlo
// del cuerpo. Se usa solo para clasificar; el cuerpo no se loguea ni se guarda.
function providerErrorCode(error: APICallError): string | undefined {
  if (!error.responseBody) return undefined;
  try {
    const body: unknown = JSON.parse(error.responseBody);
    if (typeof body !== 'object' || body === null || !('error' in body)) return undefined;
    const inner = body.error;
    if (typeof inner !== 'object' || inner === null || !('code' in inner)) return undefined;
    return typeof inner.code === 'string' ? inner.code : undefined;
  } catch {
    return undefined;
  }
}

/** Clasifica un error de AI SDK o de nuestro middleware (#323): 429, transitorio o no disponible. */
export function toProviderError(error: unknown): AssistantProviderError {
  const inner = unwrapAssistantError(error);
  if (inner instanceof AssistantProviderError) return inner;
  if (!APICallError.isInstance(inner)) {
    return new AssistantProviderError('unavailable', { cause: error });
  }
  if (inner.statusCode === 429) {
    const retryAfter = retryAfterSeconds(inner.responseHeaders);
    return new AssistantProviderError('rate_limited', {
      ...(retryAfter === undefined ? {} : { retryAfterSeconds: retryAfter }),
      cause: inner,
    });
  }
  if (
    // Sin estado HTTP: AI SDK no llegó a hablar con el proveedor (conexión, DNS, corte).
    inner.statusCode === undefined ||
    inner.statusCode === 408 ||
    inner.statusCode === 409 ||
    inner.statusCode >= 500 ||
    // Groq rechaza con 400 una llamada a herramienta mal generada por el modelo; otra generación,
    // con el modelo de respaldo, puede salir bien (#256). json_validate_failed es una respuesta JSON
    // cortada o inválida, p. ej. sin tokens para terminar de escribirla (#260).
    (inner.statusCode === 400 &&
      ['tool_use_failed', 'json_validate_failed'].includes(providerErrorCode(inner) ?? ''))
  ) {
    return new AssistantProviderError('transient', { cause: inner });
  }
  return new AssistantProviderError('unavailable', { cause: inner });
}
