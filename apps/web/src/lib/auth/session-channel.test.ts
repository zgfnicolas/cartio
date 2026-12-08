import { afterEach, describe, expect, it, vi } from 'vitest';

import { openSessionChannel } from './session-channel';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('canal de sesión entre pestañas', () => {
  it('lo que publica una pestaña le llega a la otra, y no a sí misma', async () => {
    const first = openSessionChannel();
    const second = openSessionChannel();
    const toFirst = vi.fn();
    const toSecond = vi.fn();
    first.subscribe(toFirst);
    second.subscribe(toSecond);

    first.post('logout');

    await vi.waitFor(() => expect(toSecond).toHaveBeenCalledWith('logout'));
    expect(toFirst).not.toHaveBeenCalled();
    first.close();
    second.close();
  });

  it('ignora los mensajes que no son de sesión', async () => {
    const listening = openSessionChannel();
    const listener = vi.fn();
    listening.subscribe(listener);
    const other = new BroadcastChannel('cartio-session');

    other.postMessage({ type: 'logout' });
    other.postMessage('login');

    await vi.waitFor(() => expect(listener).toHaveBeenCalledWith('login'));
    expect(listener).toHaveBeenCalledTimes(1);
    other.close();
    listening.close();
  });

  it('sin BroadcastChannel no hace nada y no falla', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const channel = openSessionChannel();

    expect(() => channel.post('login')).not.toThrow();
    const unsubscribe = channel.subscribe(vi.fn());
    unsubscribe();
    channel.close();
  });
});
