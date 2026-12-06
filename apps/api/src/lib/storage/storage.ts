import { randomUUID } from 'node:crypto';
import type { MerchantImageKind } from '@cartio/shared';
import { StorageApiError, StorageClient } from '@supabase/storage-js';
import { ApiError } from '../../middlewares/problem.ts';
import type { StorageConfig } from './storage-config.ts';

export const IMAGE_FOLDERS = ['avatars', 'merchants', 'menu-items', 'reviews'] as const;
export type ImageFolder = (typeof IMAGE_FOLDERS)[number];

// RN-17: JPG, PNG o WebP, de 2 MB como máximo. El bucket también lo limita (docs/deployment.md).
const EXTENSION_BY_CONTENT_TYPE = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;
export type ImageContentType = keyof typeof EXTENSION_BY_CONTENT_TYPE;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export const isImageContentType = (value: string): value is ImageContentType =>
  Object.hasOwn(EXTENSION_BY_CONTENT_TYPE, value);

const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID = new RegExp(`^${UUID_PATTERN}$`, 'i');
// Logo y portada agregan un segmento al formato de ruta original (RN-17, #44).
const IMAGE_PATH = new RegExp(
  `^(?:(?:${IMAGE_FOLDERS.join('|')})/${UUID_PATTERN}|merchants/${UUID_PATTERN}/(?:logo|cover))/${UUID_PATTERN}\\.(jpg|png|webp)$`,
  'i',
);

/** `true` si la ruta tiene la forma que arma `createSignedUpload` (RN-17). */
export const isImagePath = (path: string): boolean => IMAGE_PATH.test(path);

export type SignedUpload = { path: string; uploadUrl: string; token: string };
export type UploadedObject = { size: number | null; contentType: string | null };
type SignedUploadTarget = {
  ownerId: string;
  contentType: string;
} & (
  | { folder: 'merchants'; imageKind?: MerchantImageKind }
  | { folder: Exclude<ImageFolder, 'merchants'>; imageKind?: never }
);

export type ImageStorage = {
  /** URL firmada de subida a una ruta que elige el servidor, nunca el cliente (RN-17). */
  createSignedUpload(input: SignedUploadTarget): Promise<SignedUpload>;
  /** Lo que quedó subido; `null` si no existe. */
  getUploadedObject(path: string): Promise<UploadedObject | null>;
  /**
   * Valida en el servidor lo que subió el celular (RN-17): que exista, que sea JPG, PNG o WebP y
   * que no pase los 2 MB. Si no cumple, lo borra y lanza 400.
   */
  verifyUploadedImage(path: string): Promise<{ size: number; contentType: ImageContentType }>;
  /** Borra los archivos: al borrar una reseña o dar de baja a su autor (RN-17, RN-23). */
  remove(paths: readonly string[]): Promise<void>;
  publicUrl(path: string): string;
};

const unavailable = (): ApiError =>
  new ApiError(503, 'storage_unavailable', 'No pudimos conectar con el almacenamiento de imágenes');

const notConfigured = (): ApiError =>
  new ApiError(503, 'storage_not_configured', 'El almacenamiento de imágenes no está configurado');

const invalidImage = (): ApiError =>
  new ApiError(400, 'invalid_image', 'La imagen tiene que ser JPG, PNG o WebP de 2 MB como máximo');

// Las rutas y los ids salen de la base o del token, nunca del cliente: una que no tiene la forma
// esperada es un error de programación (500), no un dato inválido del usuario.
function assertImagePath(path: string): void {
  if (!isImagePath(path)) throw new Error('La ruta no es de una imagen firmada por la API');
}

const disabledStorage: ImageStorage = {
  createSignedUpload: () => Promise.reject(notConfigured()),
  getUploadedObject: () => Promise.reject(notConfigured()),
  verifyUploadedImage: () => Promise.reject(notConfigured()),
  remove: () => Promise.reject(notConfigured()),
  publicUrl: () => {
    throw notConfigured();
  },
};

export function createImageStorage(
  config: StorageConfig | null,
  options: { fetchImpl?: typeof fetch } = {},
): ImageStorage {
  if (config === null) return disabledStorage;

  const client = new StorageClient(
    `${config.supabaseUrl}/storage/v1`,
    { apikey: config.serviceRoleKey, Authorization: `Bearer ${config.serviceRoleKey}` },
    options.fetchImpl,
  );
  const bucket = client.from(config.bucket);

  const storage: ImageStorage = {
    async createSignedUpload({ folder, ownerId, contentType, imageKind }) {
      if (!isImageContentType(contentType)) {
        throw new ApiError(
          400,
          'unsupported_image_type',
          'La imagen tiene que ser JPG, PNG o WebP',
        );
      }
      if (!UUID.test(ownerId)) throw new Error('ownerId tiene que ser un UUID');
      const directory = imageKind ? `${folder}/${ownerId}/${imageKind}` : `${folder}/${ownerId}`;
      const path = `${directory}/${randomUUID()}.${EXTENSION_BY_CONTENT_TYPE[contentType]}`;
      assertImagePath(path);
      const { data, error } = await bucket.createSignedUploadUrl(path);
      if (error) throw unavailable();
      return { path: data.path, uploadUrl: data.signedUrl, token: data.token };
    },

    async getUploadedObject(path) {
      assertImagePath(path);
      const { data, error } = await bucket.info(path);
      if (error) {
        const missing =
          error instanceof StorageApiError && (error.status === 404 || error.code === 'NoSuchKey');
        if (missing) return null;
        throw unavailable();
      }
      return { size: data.size ?? null, contentType: data.contentType ?? null };
    },

    async verifyUploadedImage(path) {
      const uploaded = await storage.getUploadedObject(path);
      const { size, contentType } = uploaded ?? { size: null, contentType: null };
      if (
        size !== null &&
        size <= MAX_IMAGE_BYTES &&
        contentType &&
        isImageContentType(contentType)
      ) {
        return { size, contentType };
      }
      if (uploaded) await storage.remove([path]);
      throw invalidImage();
    },

    async remove(paths) {
      if (paths.length === 0) return;
      paths.forEach(assertImagePath);
      const { error } = await bucket.remove([...paths]);
      if (error) throw unavailable();
    },

    publicUrl(path) {
      assertImagePath(path);
      return bucket.getPublicUrl(path).data.publicUrl;
    },
  };
  return storage;
}
