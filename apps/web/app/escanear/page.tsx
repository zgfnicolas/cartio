import type { Metadata } from 'next';

import { RequireSession } from '@/components/auth/require-session';
import { ScanMerchantQrScreen } from '@/components/stamps/scan-merchant-qr-screen';

export const metadata: Metadata = {
  title: 'Sumar sello · Cartio',
  description: 'Escaneá el QR del comercio para sumar un sello por tu visita.',
  robots: { index: false },
};

export default function ScanMerchantQrPage() {
  return (
    <main>
      <RequireSession>
        <ScanMerchantQrScreen />
      </RequireSession>
    </main>
  );
}
