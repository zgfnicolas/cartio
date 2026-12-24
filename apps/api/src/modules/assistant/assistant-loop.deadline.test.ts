import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAssistantDeadline, raceWithAssistantDeadline } from './assistant-loop.deadline.ts';
import { AssistantLoopError } from './assistant-loop.errors.ts';

describe('createAssistantDeadline', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const clock = () => Date.now();

  it('informa el tiempo restante y no corta antes del plazo', () => {
    const deadline = createAssistantDeadline(undefined, clock, 20_000);
    expect(deadline.remainingMs()).toBe(20_000);
    vi.advanceTimersByTime(5_000);
    expect(deadline.remainingMs()).toBe(15_000);
    expect(() => deadline.assertActive()).not.toThrow();
    deadline.dispose();
  });

  it('al vencer el plazo aborta la señal y lanza deadline_exceeded', () => {
    const deadline = createAssistantDeadline(undefined, clock, 20_000);
    vi.advanceTimersByTime(20_000);
    expect(deadline.signal.aborted).toBe(true);
    expect(deadline.remainingMs()).toBe(0);
    expect(() => deadline.assertActive()).toThrowError(
      expect.objectContaining({ reason: 'deadline_exceeded' }),
    );
    deadline.dispose();
  });

  it('si el reloj pasó el plazo antes que el timer, assertActive también lo detecta', () => {
    let now = 0;
    const deadline = createAssistantDeadline(undefined, () => now, 1_000);
    now = 1_500;
    expect(() => deadline.assertActive()).toThrowError(
      expect.objectContaining({ reason: 'deadline_exceeded' }),
    );
    deadline.dispose();
  });

  it('la cancelación del llamador lanza cancelled y conserva la causa', () => {
    const controller = new AbortController();
    const deadline = createAssistantDeadline(controller.signal, clock, 20_000);
    controller.abort(new Error('cliente cerró'));
    expect(deadline.signal.aborted).toBe(true);
    try {
      deadline.assertActive();
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AssistantLoopError);
      expect((error as AssistantLoopError).reason).toBe('cancelled');
    }
    deadline.dispose();
  });

  it('si el llamador abortó con un AssistantLoopError (cierre del servidor) lo reenvía tal cual', () => {
    const controller = new AbortController();
    const deadline = createAssistantDeadline(controller.signal, clock, 20_000);
    controller.abort(new AssistantLoopError('shutting_down'));
    expect(() => deadline.assertActive()).toThrowError(
      expect.objectContaining({ reason: 'shutting_down' }),
    );
    deadline.dispose();
  });

  it('dispose cancela el timer: no aborta después', () => {
    const deadline = createAssistantDeadline(undefined, clock, 1_000);
    deadline.dispose();
    vi.advanceTimersByTime(5_000);
    expect(deadline.signal.aborted).toBe(false);
  });
});

describe('raceWithAssistantDeadline', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('devuelve el resultado si llega antes del plazo', async () => {
    const deadline = createAssistantDeadline(undefined, () => Date.now(), 1_000);
    await expect(raceWithAssistantDeadline(Promise.resolve('ok'), deadline)).resolves.toBe('ok');
    deadline.dispose();
  });

  it('rechaza con deadline_exceeded aunque la promesa nunca responda', async () => {
    const deadline = createAssistantDeadline(undefined, () => Date.now(), 1_000);
    const race = raceWithAssistantDeadline(new Promise<string>(() => undefined), deadline);
    const assertion = expect(race).rejects.toMatchObject({ reason: 'deadline_exceeded' });
    await vi.advanceTimersByTimeAsync(1_000);
    await assertion;
    deadline.dispose();
  });

  it('rechaza con cancelled si el llamador cancela mientras espera', async () => {
    const controller = new AbortController();
    const deadline = createAssistantDeadline(controller.signal, () => Date.now(), 20_000);
    const race = raceWithAssistantDeadline(new Promise<string>(() => undefined), deadline);
    const assertion = expect(race).rejects.toMatchObject({ reason: 'cancelled' });
    controller.abort();
    await assertion;
    deadline.dispose();
  });

  it('un rechazo que no es un Error se convierte en uno', async () => {
    const deadline = createAssistantDeadline(undefined, () => Date.now(), 1_000);
    // El proveedor puede rechazar con un valor que no es un Error: el plazo lo convierte en uno.
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors, @typescript-eslint/no-unnecessary-type-assertion
    const rejectsWithText = new Promise<string>((_resolve, reject) => reject('texto' as never));
    await expect(raceWithAssistantDeadline(rejectsWithText, deadline)).rejects.toBeInstanceOf(
      Error,
    );
    deadline.dispose();
  });

  it('no arranca si el plazo ya venció', () => {
    const controller = new AbortController();
    const deadline = createAssistantDeadline(controller.signal, () => Date.now(), 1_000);
    controller.abort();
    expect(() => raceWithAssistantDeadline(Promise.resolve('ok'), deadline)).toThrowError(
      expect.objectContaining({ reason: 'cancelled' }),
    );
    deadline.dispose();
  });
});
