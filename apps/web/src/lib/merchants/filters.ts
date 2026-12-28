import { menuItemTagSchema, merchantListQuerySchema } from '@cartio/shared';

import {
  merchantPriceRangeSchema,
  merchantTypeSchema,
  type MenuItemTag,
  type MerchantPriceRange,
  type MerchantType,
} from '../merchant-labels';

/** Filtros activos del listado de comercios que viven en la URL. */
export type MerchantFilters = {
  q?: string | undefined;
  type?: MerchantType | undefined;
  openNow?: true | undefined;
  minScore?: number | undefined;
  priceRange?: readonly MerchantPriceRange[] | undefined;
  tags?: readonly MenuItemTag[] | undefined;
};

type SearchParamsLike = Pick<URLSearchParams, 'get'>;

const searchParamSchema = merchantListQuerySchema.shape.q.unwrap();
// RN-14: Puntuación mínima en pasos de media estrella; deja afuera a los "Nuevo".
const minScoreParamSchema = merchantListQuerySchema.shape.minScore.unwrap();

function parseCommaList<T>(
  raw: string | null,
  parseItem: (part: string) => T | undefined,
): T[] | undefined {
  if (!raw) return undefined;
  const seen = new Set<T>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const parsed = parseItem(trimmed);
    if (parsed !== undefined) seen.add(parsed);
  }
  return seen.size > 0 ? [...seen] : undefined;
}

/**
 * Lee y valida los filtros desde `URLSearchParams` (entrada externa).
 * Si un parámetro viene inválido, se descarta solo ese y se conservan los válidos.
 */
export function parseMerchantFilters(searchParams: SearchParamsLike): MerchantFilters {
  const filters: MerchantFilters = {};

  const rawQ = searchParams.get('q');
  if (rawQ !== null) {
    const parsed = searchParamSchema.safeParse(rawQ);
    if (parsed.success) filters.q = parsed.data;
  }

  const rawType = searchParams.get('type');
  if (rawType !== null) {
    const parsed = merchantTypeSchema.safeParse(rawType);
    if (parsed.success) filters.type = parsed.data;
  }

  if (searchParams.get('openNow') === 'true') {
    filters.openNow = true;
  }

  const rawMinScore = searchParams.get('minScore');
  if (rawMinScore !== null && rawMinScore.trim() !== '') {
    const parsed = minScoreParamSchema.safeParse(rawMinScore);
    if (parsed.success) filters.minScore = parsed.data;
  }

  const priceRange = parseCommaList(searchParams.get('priceRange'), (part) => {
    const parsed = merchantPriceRangeSchema.safeParse(Number(part));
    return parsed.success ? parsed.data : undefined;
  });
  if (priceRange) {
    filters.priceRange = [...priceRange].sort((a, b) => a - b);
  }

  const tags = parseCommaList(searchParams.get('tags'), (part) => {
    const parsed = menuItemTagSchema.safeParse(part);
    return parsed.success ? parsed.data : undefined;
  });
  if (tags) {
    filters.tags = [...tags].sort();
  }

  return filters;
}

/** Serializa los filtros en orden estable omitiendo los vacíos. */
export function serializeMerchantFilters(filters: MerchantFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.type) params.set('type', filters.type);
  if (filters.openNow) params.set('openNow', 'true');
  if (filters.minScore !== undefined) params.set('minScore', String(filters.minScore));
  if (filters.priceRange && filters.priceRange.length > 0) {
    const uniqueSorted = [...new Set(filters.priceRange)].sort((a, b) => a - b);
    params.set('priceRange', uniqueSorted.join(','));
  }
  if (filters.tags && filters.tags.length > 0) {
    const uniqueTags = [...new Set(filters.tags)].sort();
    params.set('tags', uniqueTags.join(','));
  }
  return params;
}

/** Arma el query string para `GET /api/v1/merchants`, sumando `cursor` cuando corresponde. */
export function toMerchantListApiQuery(filters: MerchantFilters, cursor?: string): string {
  const params = serializeMerchantFilters(filters);
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/**
 * Cantidad de filtros activos, uno por chip quitable: tipo, abierto ahora, puntuación mínima y
 * cada rango de precio y cada etiqueta. Es la "N" de "Filtros · N".
 */
export function countActiveFilters(filters: MerchantFilters): number {
  return (
    (filters.type !== undefined ? 1 : 0) +
    (filters.openNow === true ? 1 : 0) +
    (filters.minScore !== undefined ? 1 : 0) +
    (filters.priceRange?.length ?? 0) +
    (filters.tags?.length ?? 0)
  );
}

export function hasActiveFilters(filters: MerchantFilters): boolean {
  return Boolean(filters.q) || countActiveFilters(filters) > 0;
}
