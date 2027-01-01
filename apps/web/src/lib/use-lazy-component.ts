'use client';

import { useEffect, useState, type ComponentType } from 'react';

/** Lo ya bajado, para que al volver a montar no parpadee la carga. */
const loaded = new WeakMap<object, unknown>();

/**
 * Baja el código de un componente cuando `enabled` es `true` (#448). A diferencia de
 * `next/dynamic`, un fallo de la descarga (sin red, un despliegue nuevo) no rompe la app: queda en
 * `failed` y `retry` vuelve a pedirlo. `load` tiene que ser estable (definida fuera del componente).
 */
export function useLazyComponent<P>(load: () => Promise<ComponentType<P>>, enabled = true) {
  const [Component, setComponent] = useState<ComponentType<P> | null>(
    () => (loaded.get(load) as ComponentType<P> | undefined) ?? null,
  );
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || Component) return;
    let cancelled = false;
    load().then(
      (next) => {
        loaded.set(load, next);
        if (!cancelled) setComponent(() => next);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [load, enabled, Component, attempt]);

  const retry = () => {
    setFailed(false);
    setAttempt((current) => current + 1);
  };

  return { Component, failed, retry };
}
