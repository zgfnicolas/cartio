import type { Metadata } from 'next';
import Link from 'next/link';

import { AuthFooter, AuthShell } from '@/components/auth/auth-layout';
import { MerchantOnboardingScreen } from '@/components/auth/merchant-onboarding-screen';
import { routes } from '@/lib/routes';

import { submitMerchantOnboarding } from './actions';
import { pageMetadata } from '@/lib/seo/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'Sumar mi comercio · Cartio',
  description: 'Solicitá el alta de tu comercio gastronómico en Cartio.',
  path: routes.merchantOnboarding,
});

export default function MerchantOnboardingPage() {
  return (
    <AuthShell artwork="kitchen" liveShowcase>
      <MerchantOnboardingScreen action={submitMerchantOnboarding} />
      <AuthFooter showMenuLink={false}>
        El equipo de Cartio revisa cada solicitud y coordina el alta del comercio por email.{' '}
        <Link href={routes.terms} className="font-semibold text-blue underline underline-offset-4">
          Términos y privacidad
        </Link>
        .
      </AuthFooter>
    </AuthShell>
  );
}
