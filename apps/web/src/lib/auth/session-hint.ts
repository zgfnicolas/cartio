'use client';

// Marca sin secretos de que en este navegador hubo un login (plan #73, decisión 6). La cookie de
// refresh es HttpOnly y la web no sabe si existe: sin la marca, el arranque no pide un refresh, así
// un visitante no hace un `POST /auth/refresh` ni ve el aviso de servidor dormido.

const key = 'cartio:session-hint';

export type SessionHint = {
  has(): boolean;
  set(): void;
  clear(): void;
};

/** Sin `localStorage` (modo privado, permisos), la marca no existe y la sesión no se recupera. */
export function createSessionHint(storage: () => Storage = () => window.localStorage): SessionHint {
  return {
    has() {
      try {
        return storage().getItem(key) === '1';
      } catch {
        return false;
      }
    },
    set() {
      try {
        storage().setItem(key, '1');
      } catch {
        // Sin la marca, al recargar hay que volver a ingresar.
      }
    },
    clear() {
      try {
        storage().removeItem(key);
      } catch {
        // Si no se pudo guardar, tampoco hay nada que borrar.
      }
    },
  };
}

export const sessionHint = createSessionHint();
