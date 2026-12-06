import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createWakeNotice } from './wake-notice';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('aviso de servidor lento (RNF-10)', () => {
  it('rnf10 aparece a los 3 s y no antes', () => {
    const notice = createWakeNotice();
    notice.start();

    vi.advanceTimersByTime(2999);
    expect(notice.isVisible()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(notice.isVisible()).toBe(true);
  });

  it('un pedido que termina antes de los 3 s nunca lo muestra', () => {
    const notice = createWakeNotice();
    const listener = vi.fn();
    notice.subscribe(listener);

    const finish = notice.start();
    vi.advanceTimersByTime(2000);
    finish();
    vi.advanceTimersByTime(5000);

    expect(notice.isVisible()).toBe(false);
    expect(listener).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('se va cuando termina el pedido lento', () => {
    const notice = createWakeNotice();
    const finish = notice.start();
    vi.advanceTimersByTime(3000);

    finish();

    expect(notice.isVisible()).toBe(false);
  });

  it('con dos pedidos lentos se va recién cuando terminan los dos', () => {
    const notice = createWakeNotice();
    const first = notice.start();
    vi.advanceTimersByTime(1000);
    const second = notice.start();
    vi.advanceTimersByTime(2000);
    expect(notice.isVisible()).toBe(true);

    first();
    expect(notice.isVisible()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(notice.isVisible()).toBe(true);
    second();
    expect(notice.isVisible()).toBe(false);
  });

  it('un pedido que recién empezó no apaga el aviso de otro que ya iba lento', () => {
    const notice = createWakeNotice();
    const slow = notice.start();
    vi.advanceTimersByTime(2000);
    const recent = notice.start();
    vi.advanceTimersByTime(1000);
    expect(notice.isVisible()).toBe(true);

    recent();
    expect(notice.isVisible()).toBe(true);
    slow();
    expect(notice.isVisible()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('terminar dos veces el mismo pedido no resta de más', () => {
    const notice = createWakeNotice();
    const first = notice.start();
    notice.start();
    vi.advanceTimersByTime(3000);

    first();
    first();

    expect(notice.isVisible()).toBe(true);
  });

  it('avisa a los suscriptores solo cuando cambia y deja de avisar al desuscribirse', () => {
    const notice = createWakeNotice();
    const listener = vi.fn();
    const unsubscribe = notice.subscribe(listener);

    const finish = notice.start();
    vi.advanceTimersByTime(3000);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    finish();

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
