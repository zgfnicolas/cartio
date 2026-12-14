// Sube las fotos del seed de demo (#104) al bucket de Supabase Storage. La base guarda solo la
// ruta; la CSP de la web solo deja ver imágenes de `*.supabase.co`, así que sin esto la demo
// quedaría sin fotos. Las rutas son deterministas: volver a subir sobrescribe (`upsert`) y el
// seed sigue siendo idempotente. Los archivos están en `assets/`, con su origen en `CREDITS.md`.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { StorageClient } from '@supabase/storage-js';
import { MAX_IMAGE_BYTES } from '../../lib/storage/storage.ts';
import type { StorageConfig } from '../../lib/storage/storage-config.ts';
import type { SeedImage } from './seed-types.ts';

export const ASSETS_DIRECTORY = fileURLToPath(new URL('./assets/', import.meta.url));

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
};

export function contentTypeOf(asset: string): string {
  const type = CONTENT_TYPES[asset.split('.').pop() ?? ''];
  if (!type) throw new Error(`Extensión de imagen no admitida: ${asset} (RN-17: JPG, PNG o WebP)`);
  return type;
}

export interface ImageUploader {
  upload(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
}

export function createSupabaseUploader(config: StorageConfig): ImageUploader {
  const client = new StorageClient(`${config.supabaseUrl}/storage/v1`, {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
  });
  const bucket = client.from(config.bucket);
  return {
    async upload(path, bytes, contentType) {
      const { error } = await bucket.upload(path, bytes, { contentType, upsert: true });
      if (error) throw new Error(`No se pudo subir ${path}: ${error.message}`);
    },
  };
}

export interface UploadDependencies {
  uploader: ImageUploader;
  /** Lee un archivo de `assets/`; falla si no existe. */
  readAsset?: (asset: string) => Promise<Uint8Array>;
  concurrency?: number;
  retries?: number;
  /** Espera entre reintentos; los tests inyectan una que no espera. */
  sleep?: (ms: number) => Promise<void>;
  onProgress?: (done: number, total: number) => void;
}

export interface UploadResult {
  uploaded: number;
  bytes: number;
}

const readFromDisk = (asset: string): Promise<Uint8Array> =>
  readFile(`${ASSETS_DIRECTORY}${asset}`);

/**
 * Sube cada imagen a su ruta. Primero lee y valida **todos** los archivos: si falta alguno o
 * pesa de más, falla antes de subir nada, así no queda el bucket a medias.
 */
export async function uploadSeedImages(
  images: readonly SeedImage[],
  deps: UploadDependencies,
): Promise<UploadResult> {
  const readAsset = deps.readAsset ?? readFromDisk;
  const assets = new Map<string, Uint8Array>();
  const problems: string[] = [];
  for (const asset of new Set(images.map((image) => image.asset))) {
    try {
      const bytes = await readAsset(asset);
      if (bytes.byteLength > MAX_IMAGE_BYTES) {
        problems.push(
          `- ${asset}: pesa ${bytes.byteLength} bytes y el máximo es ${MAX_IMAGE_BYTES} (RN-17)`,
        );
      } else {
        contentTypeOf(asset);
        assets.set(asset, bytes);
      }
    } catch (error) {
      problems.push(
        `- ${asset}: ${error instanceof Error && 'code' in error && error.code === 'ENOENT' ? 'no existe en assets/' : String(error)}`,
      );
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `No se suben las imágenes porque hay archivos con problemas:\n${problems.join('\n')}`,
    );
  }

  // El pool de Storage del plan gratuito se satura ("Too many connections issued to the
  // database", visto al cargar `cartio-prod`): pocas subidas a la vez y esperas largas.
  const retries = deps.retries ?? 5;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  // Cada tarea lleva sus bytes y su tipo, ya validados arriba: nada que buscar ni castear.
  const queue = images.map((image) => {
    const content = assets.get(image.asset);
    if (!content) throw new Error(`Falta ${image.asset} (no debería pasar: ya se validó)`);
    return { image, content, contentType: contentTypeOf(image.asset) };
  });
  const total = queue.length;
  let done = 0;
  let bytes = 0;

  const uploadOne = async (task: (typeof queue)[number]): Promise<void> => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await deps.uploader.upload(task.image.path, task.content, task.contentType);
        return;
      } catch (error) {
        if (attempt >= retries) throw error;
        await sleep(1000 * (attempt + 1));
      }
    }
  };

  const worker = async (): Promise<void> => {
    for (let task = queue.shift(); task; task = queue.shift()) {
      await uploadOne(task);
      done += 1;
      bytes += task.content.byteLength;
      deps.onProgress?.(done, total);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, deps.concurrency ?? 2) }, worker));
  return { uploaded: done, bytes };
}
