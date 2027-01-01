'use client';

import { Mail } from 'lucide-react';
import Link from 'next/link';

import { FormAlert } from '@/components/auth/form-alert';
import { ResultScreen, resultLinkClassName } from '@/components/result-screen';
import { Button } from '@/components/ui/button';
import { useResendVerification } from '@/lib/auth/use-resend-verification';
import { routes } from '@/lib/routes';

/**
 * `05-error-sin-verificar-mobile` (RN-22): el cliente con el email sin verificar no puede sumar
 * sellos. Es una pantalla de resultado y no el aviso de la barra de navegación: tiene el mismo
 * reenvío, el mismo enfriamiento y los mismos mensajes (`useResendVerification`), pero ocupa la
 * pantalla, con el email real a donde se mandó el enlace.
 */
export function UnverifiedEmailResult({ email }: { email: string }) {
  const resend = useResendVerification();

  return (
    <ResultScreen
      tone="notice-soft"
      icon={Mail}
      eyebrow="Aviso · falta un paso"
      title="Verificá tu email para continuar"
      // El mensaje del reenvío es una región viva propia, montada desde el principio.
      announce={false}
      primaryAction={
        <>
          {/* `aria-disabled` y no `disabled`: el botón no pierde el foco al trabarse. */}
          <Button
            loading={resend.isPending}
            aria-disabled={resend.coolingDown || undefined}
            onClick={() => resend.resend(email)}
          >
            Reenviar el enlace
          </Button>
          <FormAlert error={resend.error} />
        </>
      }
      secondaryAction={
        <Link href={routes.merchants} className={resultLinkClassName}>
          Seguir viendo el menú
        </Link>
      }
    >
      <p>
        Te mandamos un enlace a <strong className="font-semibold text-ink">{email}</strong>. Cuando
        lo toques, vas a poder sumar sellos, canjear y reseñar.
      </p>
      <p role="status" className="mt-3 empty:sr-only">
        {resend.isSuccess ? `Te mandamos un enlace nuevo a ${email}. Revisá también el spam.` : ''}
      </p>
      <p className="mt-3 text-xs">Podés pedirlo hasta 3 veces por hora.</p>
    </ResultScreen>
  );
}
