'use client';

import Link from 'next/link';

import { EmailVerificationNotice } from '@/components/auth/email-verification-notice';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { routes } from '@/lib/routes';

import { CustomerQrFlow } from './customer-qr-flow';
import { MyQrLayout, MyQrSkeleton } from './my-qr-layout';

export function MyQrScreen() {
  const userQuery = useCurrentUser();
  const profile = userQuery.data;

  if (userQuery.isPending) {
    return (
      <MyQrLayout>
        <div className="flex flex-1 flex-col justify-center">
          <MyQrSkeleton />
        </div>
      </MyQrLayout>
    );
  }

  // Solo sin perfil: si falla una recarga (al volver a la app con mala señal) se sigue con el que ya
  // está, para no desmontar el flujo y perder la espera o la visita confirmada.
  if (!profile) {
    return (
      <MyQrLayout>
        <div className="flex flex-1 flex-col justify-center">
          <Card role="alert" className="items-start gap-3">
            <h1 className="font-display text-h1 font-extrabold">No pudimos cargar tu perfil</h1>
            <p className="text-sm text-ink-muted">
              {userQuery.error instanceof ApiError
                ? userQuery.error.message
                : errorMessage('internal_error', 500)}
            </p>
            <Button
              variant="secondary"
              loading={userQuery.isFetching}
              onClick={() => void userQuery.refetch()}
            >
              Reintentar
            </Button>
          </Card>
        </div>
      </MyQrLayout>
    );
  }

  // RN-27: un administrador no opera como cliente.
  if (profile.role !== 'customer') {
    return (
      <MyQrLayout showMethodNav={false}>
        <div className="flex flex-1 flex-col justify-center">
          <Card className="items-start gap-3">
            <h1 className="font-display text-h1 font-extrabold">Mi QR</h1>
            <p className="text-sm text-ink-muted">Esta pantalla es solo para clientes.</p>
            <Button asChild variant="secondary">
              <Link href={routes.home}>Volver al inicio</Link>
            </Button>
          </Card>
        </div>
      </MyQrLayout>
    );
  }

  // RN-22: sin email verificado se muestra el aviso para verificar antes de emitir el QR.
  if (!profile.emailVerified) {
    return (
      <MyQrLayout>
        <div className="flex flex-1 flex-col justify-center gap-4">
          <h1 className="font-display text-h1 font-extrabold tracking-tight">Mi QR</h1>
          <EmailVerificationNotice />
        </div>
      </MyQrLayout>
    );
  }

  // RN-22 y RN-27: solo un cliente con el email verificado llega a emitir el QR. El `key` hace que un
  // cambio de usuario en la misma pestaña arranque de cero.
  return <CustomerQrFlow key={profile.id} name={profile.name} />;
}
