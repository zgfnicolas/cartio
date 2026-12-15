import { describe, expect, it, vi } from 'vitest';

import {
  buildMenuItemEmbeddingText,
  buildReviewEmbeddingText,
  createEmbeddingTaskQueue,
  createPassageEmbedder,
} from './assistant-embeddings.ts';

const fixedVector = Array.from({ length: 384 }, (_, index) => index / 384);

describe('texto canónico de embeddings', () => {
  it('arma el texto del producto con nombre, descripción y etiquetas en orden', () => {
    expect(
      buildMenuItemEmbeddingText({
        name: '  Café con leche ',
        description: '  Leche espumada ',
        tags: ['sin_tacc', 'vegano'],
      }),
    ).toBe('Café con leche. Leche espumada. sin_tacc, vegano');
  });

  it('omite descripción y etiquetas vacías sin dejar separadores', () => {
    expect(
      buildMenuItemEmbeddingText({
        name: 'Tostado',
        description: ' ',
        tags: [],
      }),
    ).toBe('Tostado');
  });

  it('arma el texto de la reseña con título y cuerpo, sin datos del autor', () => {
    expect(buildReviewEmbeddingText({ title: '  Muy rico ', body: '  Volvería. ' })).toBe(
      'Muy rico. Volvería.',
    );
  });

  it('omite el título opcional', () => {
    expect(buildReviewEmbeddingText({ title: null, body: 'Buena atención' })).toBe(
      'Buena atención',
    );
  });
});

describe('createPassageEmbedder', () => {
  it('prefija passage, normaliza la salida con el extractor y devuelve el vector fijo', async () => {
    const extractor = vi.fn().mockResolvedValue({ dims: [1, 384], data: fixedVector });
    const loadExtractor = vi.fn().mockResolvedValue(extractor);
    const embedder = createPassageEmbedder(loadExtractor);

    await expect(
      embedder.embedMenuItem({ name: 'Café', description: null, tags: [] }),
    ).resolves.toEqual(fixedVector);
    expect(loadExtractor).toHaveBeenCalledOnce();
    expect(extractor).toHaveBeenCalledWith('passage: Café');
  });

  it('prefija query y comparte la misma carga del modelo con los pasajes', async () => {
    const extractor = vi.fn().mockResolvedValue({ dims: [1, 384], data: fixedVector });
    const loadExtractor = vi.fn().mockResolvedValue(extractor);
    const embedder = createPassageEmbedder(loadExtractor);

    await expect(embedder.embedQuery('algo sin TACC')).resolves.toEqual(fixedVector);
    await expect(
      embedder.embedMenuItem({ name: 'Tostado', description: null, tags: [] }),
    ).resolves.toEqual(fixedVector);

    expect(loadExtractor).toHaveBeenCalledOnce();
    expect(extractor).toHaveBeenNthCalledWith(1, 'query: algo sin TACC');
    expect(extractor).toHaveBeenNthCalledWith(2, 'passage: Tostado');
  });

  it('comparte una única carga diferida entre llamadas concurrentes', async () => {
    const extractor = vi.fn().mockResolvedValue({ dims: [1, 384], data: fixedVector });
    let resolveLoader!: (value: typeof extractor) => void;
    const loadExtractor = vi.fn(
      () =>
        new Promise<typeof extractor>((resolve) => {
          resolveLoader = resolve;
        }),
    );
    const embedder = createPassageEmbedder(loadExtractor);
    const first = embedder.embedReview({ title: null, body: 'Primera' });
    const second = embedder.embedReview({ title: null, body: 'Segunda' });

    expect(loadExtractor).toHaveBeenCalledOnce();
    resolveLoader(extractor);
    await Promise.all([first, second]);
    expect(extractor).toHaveBeenNthCalledWith(1, 'passage: Primera');
    expect(extractor).toHaveBeenNthCalledWith(2, 'passage: Segunda');
  });

  it('permite reintentar la carga del modelo después de un rechazo', async () => {
    const extractor = vi.fn().mockResolvedValue({ dims: [1, 384], data: fixedVector });
    const loadExtractor = vi
      .fn<() => Promise<typeof extractor>>()
      .mockRejectedValueOnce(new Error('modelo no disponible'))
      .mockResolvedValueOnce(extractor);
    const embedder = createPassageEmbedder(loadExtractor);

    await expect(embedder.embedReview({ title: null, body: 'Prueba' })).rejects.toThrow(
      'modelo no disponible',
    );
    await expect(embedder.embedReview({ title: null, body: 'Prueba' })).resolves.toEqual(
      fixedVector,
    );
    expect(loadExtractor).toHaveBeenCalledTimes(2);
  });

  it('precarga el modelo una sola vez y lo comparte con el primer uso (#266)', async () => {
    const extractor = vi.fn().mockResolvedValue({ dims: [1, 384], data: fixedVector });
    const loadExtractor = vi.fn<() => Promise<typeof extractor>>().mockResolvedValue(extractor);
    const embedder = createPassageEmbedder(loadExtractor);

    await Promise.all([embedder.preload(), embedder.preload()]);
    await embedder.embedQuery('milanesas');

    expect(loadExtractor).toHaveBeenCalledOnce();
    expect(extractor).toHaveBeenCalledOnce();
  });

  it('si la precarga falla, el primer uso vuelve a intentar la carga (#266)', async () => {
    const extractor = vi.fn().mockResolvedValue({ dims: [1, 384], data: fixedVector });
    const loadExtractor = vi
      .fn<() => Promise<typeof extractor>>()
      .mockRejectedValueOnce(new Error('modelo no disponible'))
      .mockResolvedValueOnce(extractor);
    const embedder = createPassageEmbedder(loadExtractor);

    await expect(embedder.preload()).rejects.toThrow('modelo no disponible');
    await expect(embedder.embedQuery('milanesas')).resolves.toEqual(fixedVector);
    expect(loadExtractor).toHaveBeenCalledTimes(2);
  });

  it('rechaza texto vacío, dimensiones incorrectas y valores no finitos', async () => {
    const extractor = vi
      .fn()
      .mockResolvedValueOnce({ dims: [1, 383], data: fixedVector.slice(0, 383) })
      .mockResolvedValueOnce({
        dims: [1, 384],
        data: [Number.NaN, ...fixedVector.slice(1)],
      });
    const embedder = createPassageEmbedder(() => Promise.resolve(extractor));

    await expect(embedder.embedReview({ title: null, body: '  ' })).rejects.toThrow('texto vacío');
    await expect(embedder.embedReview({ title: null, body: 'Dimensiones' })).rejects.toThrow(
      'dimensiones inválidas',
    );
    await expect(embedder.embedReview({ title: null, body: 'Valores' })).rejects.toThrow(
      'valores no finitos',
    );
  });
});

describe('createEmbeddingTaskQueue', () => {
  it('procesa una sola tarea a la vez y reemplaza la tarea pendiente con la misma clave', async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const completed: string[] = [];
    const queue = createEmbeddingTaskQueue({ onTaskError: vi.fn() });

    expect(queue.enqueue('first', async () => firstGate)).toBe(true);
    expect(
      queue.enqueue('menu:item-1', () =>
        Promise.resolve().then(() => {
          completed.push('old');
        }),
      ),
    ).toBe(true);
    expect(
      queue.enqueue('menu:item-1', () =>
        Promise.resolve().then(() => {
          completed.push('latest');
        }),
      ),
    ).toBe(true);
    expect(completed).toEqual([]);

    releaseFirst();
    await vi.waitFor(() => expect(completed).toEqual(['latest']));
  });

  it('limita las tareas pendientes sin rechazar la actualización de una clave ya en cola', async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const completed = vi.fn();
    const queue = createEmbeddingTaskQueue({ maxPending: 1, onTaskError: vi.fn() });

    expect(queue.enqueue('active', () => firstGate)).toBe(true);
    expect(queue.enqueue('pending', () => Promise.resolve().then(completed))).toBe(true);
    expect(queue.enqueue('pending', () => Promise.resolve().then(completed))).toBe(true);
    expect(queue.enqueue('overflow', () => Promise.resolve())).toBe(false);
    releaseFirst();
    await vi.waitFor(() => expect(completed).toHaveBeenCalledOnce());
  });

  it('registra el fallo de una tarea y sigue con la siguiente', async () => {
    const onTaskError = vi.fn();
    const completed = vi.fn();
    const queue = createEmbeddingTaskQueue({ onTaskError });

    queue.enqueue('review:failed', () => Promise.reject(new Error('inference failed')));
    queue.enqueue('review:next', () =>
      Promise.resolve().then(() => {
        completed();
      }),
    );

    await vi.waitFor(() => expect(completed).toHaveBeenCalledOnce());
    expect(onTaskError).toHaveBeenCalledWith('review:failed', expect.any(Error));
  });

  it('whenIdle se resuelve enseguida con la cola vacía y después de la última tarea (#266)', async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const completed: string[] = [];
    const queue = createEmbeddingTaskQueue({ onTaskError: vi.fn() });

    await queue.whenIdle();

    queue.enqueue('first', () => firstGate);
    queue.enqueue('second', () =>
      Promise.resolve().then(() => {
        completed.push('second');
      }),
    );
    const idle = queue.whenIdle().then(() => completed.push('idle'));
    releaseFirst();
    await idle;

    expect(completed).toEqual(['second', 'idle']);
  });

  it('whenIdle también se resuelve si la última tarea falla (#266)', async () => {
    const queue = createEmbeddingTaskQueue({ onTaskError: vi.fn() });

    queue.enqueue('review:failed', () => Promise.reject(new Error('inference failed')));

    await expect(queue.whenIdle()).resolves.toBeUndefined();
  });

  it('whenIdle resuelve a todos los que esperan y puede usarse otra vez después (#266)', async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const queue = createEmbeddingTaskQueue({ onTaskError: vi.fn() });
    const resolved: string[] = [];

    queue.enqueue('first', () => firstGate);
    const waiters = ['a', 'b', 'c'].map((name) =>
      queue.whenIdle().then(() => {
        resolved.push(name);
      }),
    );
    await Promise.resolve();
    expect(resolved).toEqual([]);

    releaseFirst();
    await Promise.all(waiters);
    expect(resolved).toEqual(['a', 'b', 'c']);

    queue.enqueue('second', () => Promise.resolve());
    await expect(queue.whenIdle()).resolves.toBeUndefined();
  });
});
