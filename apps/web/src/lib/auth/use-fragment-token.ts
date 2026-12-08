'use client';

// Token de los enlaces de los mails (plan #73, decisión 3). Viaja en el fragmento (`#token=…`),
// que el navegador nunca manda al servidor: por eso el HTML del servidor no lo ve y esto se lee
// solo en el navegador. Se lee una vez y se borra de la URL, para que no quede en el historial, en
// una captura de pantalla ni en un favorito.

import { opaqueAuthTokenSchema } from '@cartio/shared';
import { useEffect, useState, useSyncExternalStore } from 'react';

export type FragmentToken =
  /** Todavía no se leyó: el HTML del servidor y la hidratación. */
  | { status: 'reading' }
  /** La URL no trae `#token=`: se llegó sin enlace. */
  | { status: 'absent' }
  /** Trae un token con una forma que la API nunca emite: no vale la pena preguntarle. */
  | { status: 'invalid' }
  | { status: 'valid'; token: string };

const reading: FragmentToken = { status: 'reading' };

export function parseFragmentToken(hash: string): FragmentToken {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('token');
  if (token === null) return { status: 'absent' };
  const parsed = opaqueAuthTokenSchema.safeParse(token);
  return parsed.success ? { status: 'valid', token: parsed.data } : { status: 'invalid' };
}

/** Saca el fragmento de la URL sin navegar, sin tocar path ni query y sin perder el estado de Next. */
function removeFragment(): void {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, '', `${pathname}${search}`);
}

/** El fragmento no cambia mientras la pantalla está abierta: la primera lectura queda guardada. */
function createFragmentReader() {
  let snapshot: FragmentToken | undefined;
  return {
    subscribe: () => () => undefined,
    getSnapshot: (): FragmentToken => (snapshot ??= parseFragmentToken(window.location.hash)),
  };
}

const serverSnapshot = (): FragmentToken => reading;

export function useFragmentToken(): FragmentToken {
  const [reader] = useState(createFragmentReader);
  const fragment = useSyncExternalStore(reader.subscribe, reader.getSnapshot, serverSnapshot);

  useEffect(() => {
    if (fragment.status === 'valid' || fragment.status === 'invalid') removeFragment();
  }, [fragment]);

  return fragment;
}
