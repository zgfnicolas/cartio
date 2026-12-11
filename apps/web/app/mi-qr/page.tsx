import type { Metadata } from 'next';

import { RequireSession } from '@/components/auth/require-session';
import { MyQrScreen } from '@/components/stamps/my-qr-screen';

export const metadata: Metadata = {
  title: 'Mi QR · Cartio',
  description: 'Mostrá tu QR personal en la caja para sumar sellos.',
  robots: { index: false },
};

export default function MyQrPage() {
  return (
    <main>
      <RequireSession>
        <MyQrScreen />
      </RequireSession>
    </main>
  );
}
