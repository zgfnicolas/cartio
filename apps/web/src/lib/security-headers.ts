// Headers de seguridad de la web (ADR 0013). La CSP con nonce la arma `proxy.ts` en cada pedido;
// los headers fijos los pone `next.config.ts`. Ninguno se aplica a `/api/*`: esas respuestas
// conservan los headers de la API.

/** Headers fijos de todas las páginas y archivos de la web. */
export const staticSecurityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Vercel pone HSTS en *.vercel.app, pero no en un dominio propio.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  // Aísla la ventana de las que abra otro sitio (window.opener).
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    // Solo cámara (lector de QR) y ubicación (mapa), y solo del propio sitio.
    value:
      'camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), browsing-topics=()',
  },
] as const;

/** CSP de la página "Sin conexión": HTML estático sin JavaScript, con estilos inline. */
export const offlinePageCsp =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** Nonce de un solo uso: 128 bits aleatorios en base64. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/**
 * Origen de Supabase Storage para la CSP (plan #74, decisión 2), a partir de `STORAGE_ORIGIN`. Solo
 * vale un origen pelado (`https://x.supabase.co`, sin ruta, query ni barra final) con `https:`; en
 * desarrollo también `http:`, para un Storage local. Cualquier otra cosa devuelve `undefined` y la
 * CSP queda sin Storage: la foto no se sube ni se ve, pero nada más se abre.
 */
export function parseStorageOrigin(value: string | undefined, isDev: boolean): string | undefined {
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  const allowedProtocol = url.protocol === 'https:' || (isDev && url.protocol === 'http:');
  // `URL` acepta `*` en el host, y en la CSP sería un comodín: solo letras, dígitos, puntos y guiones.
  const plainHost = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(url.hostname);
  if (!allowedProtocol || !plainHost || url.origin !== value) return undefined;
  return url.origin;
}

/** Origen por defecto de las teselas del mapa (OpenStreetMap). */
export const DEFAULT_MAP_TILE_ORIGIN = 'https://tile.openstreetmap.org';

/**
 * Origen de las teselas del mapa para `img-src` a partir de `NEXT_PUBLIC_MAP_TILES_URL`.
 * A diferencia de `STORAGE_ORIGIN`, la URL suele incluir la plantilla `/{z}/{x}/{y}.png`.
 * Solo acepta `https:` (o `http:` en desarrollo), sin credenciales ni comodines; si falta o es
 * inválida, vuelve al origen oficial de OpenStreetMap.
 */
export function parseTileOrigin(value: string | undefined, isDev: boolean): string {
  if (!value) return DEFAULT_MAP_TILE_ORIGIN;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return DEFAULT_MAP_TILE_ORIGIN;
  }
  const allowedProtocol = url.protocol === 'https:' || (isDev && url.protocol === 'http:');
  const plainHost = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(url.hostname);
  if (!allowedProtocol || !plainHost || url.username !== '' || url.password !== '') {
    return DEFAULT_MAP_TILE_ORIGIN;
  }
  return url.origin;
}

/**
 * CSP de las páginas de Next, con el nonce del pedido. En desarrollo React necesita `eval`.
 * `img-src` deja las fotos públicas de Supabase (`https://*.supabase.co`, desde el listado de #75)
 * y las teselas de OpenStreetMap (`tileOrigin`). El origen de Storage, si lo hay, solo se suma a
 * `img-src` (la foto, también en un Storage local) y a `connect-src` (la subida con la URL firmada).
 *
 * `style-src` difiere por entorno (#185). En producción va con el nonce, sin `'unsafe-inline'`. En
 * desarrollo va `'unsafe-inline'` sin nonce: el botón y los overlays de error de Next insertan
 * `<style>` sin nonce y usan atributos `style`, que solo deja pasar `'unsafe-inline'`, y el navegador
 * lo ignora si la directiva también tiene un nonce. Los `<style nonce>` de Radix (`StyleNonce`) entran
 * en los dos entornos.
 */
export function buildContentSecurityPolicy(
  nonce: string,
  isDev: boolean,
  storageOrigin?: string,
  tileOrigin: string = DEFAULT_MAP_TILE_ORIGIN,
): string {
  const storage = storageOrigin ? ` ${storageOrigin}` : '';
  const extraStorageImg = storageOrigin && storageOrigin !== tileOrigin ? ` ${storageOrigin}` : '';
  return [
    "default-src 'self'",
    // `'wasm-unsafe-eval'` habilita WebAssembly (`zxing_reader.wasm` de `'self'`) sin abrir `unsafe-eval` de JS.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ''}`,
    isDev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    `img-src 'self' data: blob: https://*.supabase.co ${tileOrigin}${extraStorageImg}`,
    "font-src 'self'",
    `connect-src 'self'${storage}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}
