export type AssistantLoopFailure =
  | 'cancelled'
  | 'shutting_down'
  | 'deadline_exceeded'
  | 'context_too_large'
  | 'provider_rate_limited'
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
  if (error instanceof AssistantProviderError && error.reason === 'rate_limited') {
    return new AssistantLoopError('provider_rate_limited', {
      ...(error.retryAfterSeconds === undefined
        ? {}
        : { retryAfterSeconds: error.retryAfterSeconds }),
      cause: error,
    });
  }
  return new AssistantLoopError('provider_unavailable', { cause: error });
}
