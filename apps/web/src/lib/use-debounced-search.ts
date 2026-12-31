'use client';

import { useEffect, useRef, useState } from 'react';

const SEARCH_DEBOUNCE_MS = 200;

/**
 * Campo de búsqueda cuyo valor vive en la URL: se escribe al instante y se confirma al dejar de
 * escribir o con Enter, así la URL no cambia en cada tecla.
 */
export function useDebouncedSearch(query: string, onCommit: (value: string) => void) {
  const [searchText, setSearchText] = useState(query);
  const lastCommittedRef = useRef(query);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCommitRef = useRef(onCommit);

  useEffect(() => {
    onCommitRef.current = onCommit;
  });

  const cancelPending = () => {
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  };

  // Sincroniza el campo solo cuando la búsqueda cambia desde afuera (ej. "Limpiar filtros" o
  // historial), sin pisar espacios finales ni búsquedas en curso mientras se escribe.
  useEffect(() => {
    if (query === lastCommittedRef.current) return;
    cancelPending();
    lastCommittedRef.current = query;
    setSearchText(query);
  }, [query]);

  useEffect(() => cancelPending, []);

  const commitSearch = (rawValue: string) => {
    cancelPending();
    const trimmed = rawValue.trim();
    const changed = trimmed !== lastCommittedRef.current;
    lastCommittedRef.current = trimmed;
    if (changed) onCommitRef.current(trimmed);
  };

  const changeSearch = (value: string) => {
    setSearchText(value);
    cancelPending();
    if (value.trim() === '') {
      commitSearch('');
      return;
    }
    debounceRef.current = setTimeout(() => commitSearch(value), SEARCH_DEBOUNCE_MS);
  };

  return { searchText, changeSearch, commitSearch };
}
