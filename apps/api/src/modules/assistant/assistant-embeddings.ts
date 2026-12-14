import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { env as transformersEnv, pipeline } from '@huggingface/transformers';

const EMBEDDINGS_MODEL = 'Xenova/multilingual-e5-small';
const EMBEDDINGS_DTYPE = 'q8';
const EMBEDDINGS_DIMENSIONS = 384;
const EMBEDDINGS_CACHE_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../.cache/huggingface',
);

transformersEnv.cacheDir = EMBEDDINGS_CACHE_DIR;

type EmbeddingOutput = {
  dims: readonly number[];
  data: ArrayLike<number | bigint>;
};

type EmbeddingExtractor = (text: string) => Promise<EmbeddingOutput>;
type ExtractorLoader = () => Promise<EmbeddingExtractor>;

export type EmbeddingTaskQueue = {
  enqueue(key: string, task: () => Promise<void>): boolean;
};

type EmbeddingTaskQueueOptions = {
  maxPending?: number;
  onTaskError: (key: string, error: unknown) => void;
};

export type MenuItemEmbeddingInput = {
  name: string;
  description: string | null;
  tags: readonly string[];
};

export type ReviewEmbeddingInput = {
  title: string | null;
  body: string;
};

export function createEmbeddingTaskQueue({
  maxPending = 100,
  onTaskError,
}: EmbeddingTaskQueueOptions) {
  const pending = new Map<string, () => Promise<void>>();
  let running = false;

  function runNext() {
    if (running) return;
    const next = pending.entries().next().value as [string, () => Promise<void>] | undefined;
    if (!next) return;

    const [key, task] = next;
    pending.delete(key);
    running = true;
    const finish = () => {
      running = false;
      runNext();
    };

    void Promise.resolve()
      .then(task)
      .then(finish, (error: unknown) => {
        try {
          onTaskError(key, error);
        } finally {
          finish();
        }
      });
  }

  return {
    enqueue(key: string, task: () => Promise<void>) {
      if (!pending.has(key) && pending.size >= maxPending) return false;
      pending.set(key, task);
      runNext();
      return true;
    },
  } satisfies EmbeddingTaskQueue;
}

export function buildMenuItemEmbeddingText(item: MenuItemEmbeddingInput): string {
  return [item.name, item.description, item.tags.join(', ')]
    .filter((part): part is string => part !== null && part.trim().length > 0)
    .map((part) => part.trim())
    .join('. ');
}

export function buildReviewEmbeddingText(review: ReviewEmbeddingInput): string {
  return [review.title, review.body]
    .filter((part): part is string => part !== null && part.trim().length > 0)
    .map((part) => part.trim())
    .join('. ');
}

async function loadModelExtractor(): Promise<EmbeddingExtractor> {
  const extractor = await pipeline('feature-extraction', EMBEDDINGS_MODEL, {
    dtype: EMBEDDINGS_DTYPE,
    local_files_only: true,
  });
  return async (text) => extractor(text, { pooling: 'mean', normalize: true });
}

export function createPassageEmbedder(loadExtractor: ExtractorLoader = loadModelExtractor) {
  let extractorPromise: Promise<EmbeddingExtractor> | undefined;

  async function embed(text: string, prefix: 'query' | 'passage'): Promise<number[]> {
    const content = text.trim();
    if (!content) throw new Error('No se puede generar un embedding con texto vacío');

    extractorPromise ??= loadExtractor();
    let extractor: EmbeddingExtractor;
    try {
      extractor = await extractorPromise;
    } catch (error) {
      extractorPromise = undefined;
      throw error;
    }

    const output = await extractor(`${prefix}: ${content}`);
    if (
      output.dims.length !== 2 ||
      output.dims[0] !== 1 ||
      output.dims[1] !== EMBEDDINGS_DIMENSIONS ||
      output.data.length !== EMBEDDINGS_DIMENSIONS
    ) {
      throw new Error('El modelo devolvió un embedding con dimensiones inválidas');
    }

    const embedding = Array.from(output.data, (value) =>
      typeof value === 'number' ? value : Number.NaN,
    );
    if (!embedding.every(Number.isFinite)) {
      throw new Error('El modelo devolvió valores no finitos en el embedding');
    }
    return embedding;
  }

  return {
    embedMenuItem(item: MenuItemEmbeddingInput) {
      return embed(buildMenuItemEmbeddingText(item), 'passage');
    },
    embedReview(review: ReviewEmbeddingInput) {
      return embed(buildReviewEmbeddingText(review), 'passage');
    },
    embedQuery(text: string) {
      return embed(text, 'query');
    },
  };
}

export const passageEmbedder = createPassageEmbedder();
