import '@/styles/globals.css';

import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Inter, Space_Mono } from 'next/font/google';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import type { ReactNode } from 'react';

import { ServiceWorkerRegistration } from '@/components/service-worker-registration';
import { StyleNonce } from '@/components/style-nonce';

import { Providers } from './providers';

// next/font descarga las fuentes en el build y las sirve desde el propio sitio (docs/design.md).
const display = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-bricolage',
  display: 'swap',
});
const sans = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const mono = Space_Mono({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-space-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Cartio',
  description: 'Menús, sellos por visita y reseñas verificadas de comercios gastronómicos.',
  applicationName: 'Cartio',
  icons: { apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  themeColor: '#e3dad8',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Renderizado por pedido: la CSP lleva un nonce nuevo en cada uno y Next lo pone en sus
  // scripts al renderizar (proxy.ts). Una página estática quedaría con scripts sin nonce.
  await connection();
  const nonce = (await headers()).get('x-nonce');

  return (
    <html lang="es-AR" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <StyleNonce nonce={nonce} />
        <Providers>{children}</Providers>
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
