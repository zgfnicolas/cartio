import { describe, expect, it, vi } from 'vitest';

import { runEmbeddingsStartup } from './assistant-embeddings-startup.ts';

const setup = () => ({
  preload: vi.fn(() => Promise.resolve()),
  reconcile: vi.fn(() => Promise.resolve()),
  logger: { info: vi.fn(), warn: vi.fn() },
});

describe('runEmbeddingsStartup', () => {
  it('precarga el modelo, lo registra con su duración y después reconcilia (#266)', async () => {
    const { preload, reconcile, logger } = setup();
    const order: string[] = [];
    preload.mockImplementation(() => {
      order.push('precarga');
      return Promise.resolve();
    });
    reconcile.mockImplementation(() => {
      order.push('reconcilia');
      return Promise.resolve();
    });
    const now = vi.fn().mockReturnValueOnce(1_000).mockReturnValueOnce(3_500);

    await runEmbeddingsStartup({ enabled: true, preload, reconcile, logger, now });

    expect(order).toEqual(['precarga', 'reconcilia']);
    expect(logger.info).toHaveBeenCalledWith(
      { event: 'assistant.embeddings_preloaded', durationMs: 2_500 },
      expect.any(String),
    );
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('con EMBEDDINGS_PRELOAD en false no precarga ni reconcilia (#266)', async () => {
    const { preload, reconcile, logger } = setup();

    await runEmbeddingsStartup({ enabled: false, preload, reconcile, logger });

    expect(preload).not.toHaveBeenCalled();
    expect(reconcile).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('si la precarga falla no reconcilia, lo registra sin el mensaje y no rechaza (#266)', async () => {
    const { preload, reconcile, logger } = setup();
    preload.mockRejectedValue(new TypeError('modelo no disponible: /ruta/privada'));

    await expect(
      runEmbeddingsStartup({ enabled: true, preload, reconcile, logger }),
    ).resolves.toBeUndefined();

    expect(reconcile).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { event: 'assistant.embeddings_preload_failed', errorName: 'TypeError' },
      expect.any(String),
    );
  });

  it('si falla la reconciliación también se registra sin tumbar el proceso (#266)', async () => {
    const { preload, reconcile, logger } = setup();
    reconcile.mockRejectedValue(new Error('base caída'));

    await expect(
      runEmbeddingsStartup({ enabled: true, preload, reconcile, logger }),
    ).resolves.toBeUndefined();

    expect(logger.warn).toHaveBeenCalledWith(
      { event: 'assistant.embeddings_preload_failed', errorName: 'Error' },
      expect.any(String),
    );
  });
});
