// Supabase Storage para las imágenes (docs/sad.md › Tiempo y archivos). La clave de servicio vive
// solo en la API: nunca llega a la web.

export type StorageConfig = { supabaseUrl: string; serviceRoleKey: string; bucket: string };

const blank = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value.trim();

/**
 * Valida las variables de Storage. En desarrollo, sin `SUPABASE_URL` devuelve `null` y el
 * adaptador responde 503 (decisión 5 de docs/plans/34-mail-and-storage-adapters.md).
 *
 * @throws {Error} Un solo error con una línea por variable con problema, sin sus valores.
 */
export function loadStorageConfig(
  source: Readonly<Record<string, string | undefined>>,
): StorageConfig | null {
  const production = source.NODE_ENV === 'production';
  const url = blank(source.SUPABASE_URL);
  const key = blank(source.SUPABASE_SERVICE_ROLE_KEY);
  const bucket = blank(source.STORAGE_BUCKET) ?? 'images';
  if (!url && !key && !production) return null;

  const problems: string[] = [];
  let supabaseUrl = '';
  if (!url) {
    problems.push('- SUPABASE_URL: falta');
  } else {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') throw new Error('protocolo');
      supabaseUrl = parsed.origin;
    } catch {
      problems.push('- SUPABASE_URL: tiene que ser una URL https');
    }
  }
  if (!key) problems.push('- SUPABASE_SERVICE_ROLE_KEY: falta');
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(bucket)) {
    problems.push('- STORAGE_BUCKET: solo minúsculas, números y guiones');
  }

  if (problems.length > 0 || !key) {
    throw new Error(`Configuración inválida de Storage:\n${problems.join('\n')}`);
  }
  return { supabaseUrl, serviceRoleKey: key, bucket };
}
