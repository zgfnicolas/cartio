'use client';

// Paso 2 de la subida de una foto (plan #74, decisión 5): el navegador sube el archivo directo a
// Supabase Storage con la URL firmada que dio la API. Es otro origen, así que no pasa por
// `apiClient`: sin `Authorization`, sin cookies y sin reintentos (el cupo ya se cobró en el paso 1).
// El cuerpo va binario con su `Content-Type`; según el código de storage-js, Storage lo acepta igual
// que el `FormData` de su `uploadToSignedUrl`. Todavía no se probó contra un Storage real.

import type { ImageContentType } from '@cartio/shared';

import { ApiError } from '@/lib/api/api-error';

export type SignedUpload = {
  /** URL firmada tal como la devolvió la API, con el token en la query. */
  uploadUrl: string;
  blob: Blob;
  contentType: ImageContentType;
};

export type UploadToSignedUrl = (
  upload: SignedUpload,
  options?: { signal?: AbortSignal | undefined },
) => Promise<void>;

/**
 * Defensa en profundidad: la URL firmada viene de la API, pero solo se sube a `https:` (`http:` en
 * desarrollo, para un Storage local). La CSP, además, solo deja salir hacia `STORAGE_ORIGIN`.
 */
function isUploadable(uploadUrl: string): boolean {
  try {
    const { protocol } = new URL(uploadUrl);
    return (
      protocol === 'https:' || (process.env.NODE_ENV === 'development' && protocol === 'http:')
    );
  } catch {
    return false;
  }
}

/**
 * Arma la subida con el `fetch` dado; los tests pasan uno que anota el pedido. Por defecto lee
 * `globalThis.fetch` en cada llamada, no al importar el módulo.
 */
export function createSignedUploader(
  fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init),
): UploadToSignedUrl {
  return async function uploadToSignedUrl({ uploadUrl, blob, contentType }, { signal } = {}) {
    if (!isUploadable(uploadUrl)) throw new ApiError(0, 'storage_unavailable');
    let response: Response;
    try {
      response = await fetchImpl(uploadUrl, {
        method: 'PUT',
        body: blob,
        // `x-upsert: false`: la ruta es nueva en cada subida; nunca se pisa un archivo.
        headers: { 'Content-Type': contentType, 'x-upsert': 'false' },
        credentials: 'omit',
        cache: 'no-store',
        // La URL de la página no le sirve a Storage.
        referrerPolicy: 'no-referrer',
        signal: signal ?? null,
      });
    } catch {
      signal?.throwIfAborted();
      throw new ApiError(0, 'storage_unavailable');
    }
    // El cuerpo no interesa; se descarta para liberar la conexión.
    await response.body?.cancel().catch(() => undefined);
    if (!response.ok) throw new ApiError(response.status, 'storage_unavailable');
  };
}

export const uploadToSignedUrl: UploadToSignedUrl = createSignedUploader();
