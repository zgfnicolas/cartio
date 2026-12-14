'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { ServerWakeNotice } from '@/components/server-wake-notice';
import { ApiError } from '@/lib/api/api-error';
import { SessionProvider } from '@/lib/auth/session-provider';

/**
 * Los pedidos a la API ya los reintenta el cliente (src/lib/api/transport.ts): si TanStack Query
 * insistiera encima, el tiempo de espera se multiplicaría. Otros errores sí mantienen su política.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: (failureCount, error) => !(error instanceof ApiError) && failureCount < 3 },
      mutations: { retry: false },
    },
  });
}

/**
 * Proveedores del navegador. El QueryClient se crea una vez por pestaña, nunca en el módulo. La
 * sesión va adentro: al cerrarla limpia la caché.
 */
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>{children}</SessionProvider>
      <ServerWakeNotice />
    </QueryClientProvider>
  );
}
