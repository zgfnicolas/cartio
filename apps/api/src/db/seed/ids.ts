import { createHash } from 'node:crypto';

/**
 * UUID determinista a partir de un nombre (`merchant:cafe-aurora`): la misma entrada da siempre
 * el mismo id, así el seed es idempotente y los tests pueden citar filas por nombre. Tiene la
 * forma de un UUID v4 válido, en hexadecimal minúscula, que es lo que exigen las rutas de las
 * imágenes (`isImagePath`).
 */
export function seedId(name: string): string {
  const bytes = createHash('sha1').update(`cartio-seed:${name}`).digest().subarray(0, 16);
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
