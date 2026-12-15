'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { routes } from '@/lib/routes';

import { useAssistant } from './assistant-provider';

/** Abre el panel del asistente y deja la pantalla de comercios debajo (#269). */
export function OpenAssistant() {
  const router = useRouter();
  const { setOpen } = useAssistant();

  useEffect(() => {
    setOpen(true);
    router.replace(routes.home);
  }, [router, setOpen]);

  return null;
}
