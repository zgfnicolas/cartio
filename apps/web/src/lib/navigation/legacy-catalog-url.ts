// Hasta #446 los catálogos vivían en la portada (`/?view=map`, `/?mode=platos` y los filtros en la
// query). Los enlaces guardados siguen sirviendo: la portada redirige al catálogo que corresponde.

import { parseMenuItemFilters, serializeMenuItemFilters } from '../menu/filters';
import { parseMerchantFilters, serializeMerchantFilters } from '../merchants/filters';
import { routes } from '../routes';

function withQuery(path: string, params: URLSearchParams): string {
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

/** Adónde redirigir una URL vieja de la portada, o `null` si se queda en la portada. */
export function legacyCatalogUrl(searchParams: Pick<URLSearchParams, 'get'>): string | null {
  if (searchParams.get('mode') === 'platos') {
    return withQuery(
      routes.menuItems,
      serializeMenuItemFilters(parseMenuItemFilters(searchParams)),
    );
  }

  const params = serializeMerchantFilters(parseMerchantFilters(searchParams));
  if (searchParams.get('view') === 'map') params.set('view', 'map');
  return params.size > 0 ? withQuery(routes.merchants, params) : null;
}
