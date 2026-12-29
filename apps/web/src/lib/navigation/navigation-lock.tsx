'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

type NavigationLockContextValue = {
  locked: boolean;
  setLocked: (locked: boolean) => void;
};

const defaultLock: NavigationLockContextValue = {
  locked: false,
  setLocked: () => {},
};

const NavigationLockContext = createContext<NavigationLockContextValue>(defaultLock);

/**
 * Permite que una pantalla con una operación crítica en curso (por ejemplo la confirmación de
 * entrega de un canje con `idempotencyKey` en memoria en `/caja/[merchantId]`, `RN-07`) oculte
 * temporalmente las salidas globales de `AppShell` igual que oculta "Salir".
 */
export function NavigationLockProvider({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState(false);
  const value = useMemo(() => ({ locked, setLocked }), [locked]);
  return <NavigationLockContext.Provider value={value}>{children}</NavigationLockContext.Provider>;
}

export function useNavigationLock(): NavigationLockContextValue {
  return useContext(NavigationLockContext);
}
