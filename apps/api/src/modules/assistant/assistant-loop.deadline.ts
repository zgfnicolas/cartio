import { AssistantLoopError } from './assistant-loop.errors.ts';

export type AssistantDeadline = {
  signal: AbortSignal;
  remainingMs: () => number;
  assertActive: () => void;
  dispose: () => void;
};

export function createAssistantDeadline(
  parentSignal: AbortSignal | undefined,
  now: () => number,
  timeoutMs: number,
): AssistantDeadline {
  const deadlineAt = now() + timeoutMs;
  const deadlineController = new AbortController();
  const callerSignal = parentSignal ?? new AbortController().signal;
  const signal = AbortSignal.any([callerSignal, deadlineController.signal]);
  const timer = setTimeout(
    () => deadlineController.abort(new AssistantLoopError('deadline_exceeded')),
    timeoutMs,
  );

  const abortError = () => {
    if (callerSignal.aborted) {
      const reason: unknown = callerSignal.reason;
      return reason instanceof AssistantLoopError
        ? reason
        : new AssistantLoopError('cancelled', { cause: reason });
    }
    return new AssistantLoopError('deadline_exceeded');
  };

  return {
    signal,
    remainingMs: () => Math.max(0, Math.floor(deadlineAt - now())),
    assertActive() {
      if (callerSignal.aborted || deadlineController.signal.aborted) throw abortError();
      if (now() >= deadlineAt) {
        deadlineController.abort(new AssistantLoopError('deadline_exceeded'));
        throw abortError();
      }
    },
    dispose: () => clearTimeout(timer),
  };
}

export function raceWithAssistantDeadline<T>(
  promise: Promise<T>,
  deadline: AssistantDeadline,
): Promise<T> {
  try {
    deadline.assertActive();
  } catch (error) {
    void promise.catch(() => {});
    throw error;
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      try {
        deadline.assertActive();
      } catch (error) {
        reject(
          error instanceof Error ? error : new Error('Se canceló la consulta', { cause: error }),
        );
      }
    };
    deadline.signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        deadline.signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        deadline.signal.removeEventListener('abort', onAbort);
        reject(
          error instanceof Error
            ? error
            : new Error('Falló la consulta del asistente', { cause: error }),
        );
      },
    );
  });
}
