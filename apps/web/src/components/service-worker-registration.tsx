'use client';

import { useEffect } from 'react';

/**
 * Registra el service worker propio (`public/sw.js`) solo en producción. En desarrollo lo quita,
 * para que no sirva archivos viejos mientras Next recarga los cambios.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    if (process.env.NODE_ENV !== 'production') {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => Promise.all(registrations.map((r) => r.unregister())));
      return;
    }

    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch((error: unknown) => {
        // Sin SW la app funciona igual, solo sin la página "Sin conexión".
        console.warn('No se pudo registrar el service worker', error);
      });
  }, []);

  return null;
}
